import { describe, expect, it } from "vitest"
import {
    formatDocumentNumber,
    nextInvoiceNumber,
    nextQuoteNumber,
    parseDocumentSequence,
} from "@/lib/numbering"
import type { TenantScope } from "@/lib/workspaces/scope"

describe("parseDocumentSequence", () => {
    it("extrae la parte numérica del número de documento", () => {
        expect(parseDocumentSequence("COT-2026-001")).toBe(1)
        expect(parseDocumentSequence("FAC-2026-042")).toBe(42)
    })

    it("soporta secuencias de más de 999 sin perder dígitos", () => {
        expect(parseDocumentSequence("COT-2026-1000")).toBe(1000)
    })

    it("devuelve 0 para formatos desconocidos", () => {
        expect(parseDocumentSequence("COT-SIN-NUMERO")).toBe(0)
        expect(parseDocumentSequence("")).toBe(0)
    })
})

describe("formatDocumentNumber", () => {
    it("usa el prefijo del tipo y rellena a tres dígitos", () => {
        expect(formatDocumentNumber("QUOTE", 2026, 1)).toBe("COT-2026-001")
        expect(formatDocumentNumber("INVOICE", 2026, 42)).toBe("FAC-2026-042")
    })

    it("no trunca números de cuatro cifras", () => {
        expect(formatDocumentNumber("QUOTE", 2026, 1000)).toBe("COT-2026-1000")
    })
})

type FakeQuotes = { workspaceId: string; quoteNumber: string }[]
type FakeInvoices = { workspaceId: string; invoiceNumber: string }[]

function createFakeTx(seed: { quotes?: FakeQuotes; invoices?: FakeInvoices } = {}) {
    const sequences = new Map<
        string,
        { workspaceId: string; type: string; year: number; userId: string; value: number }
    >()
    const quotes = seed.quotes ?? []
    const invoices = seed.invoices ?? []
    const key = (workspaceId: string, type: string, year: number) =>
        `${workspaceId}:${type}:${year}`

    const tx = {
        documentSequence: {
            findUnique: async ({ where }: { where: { workspaceId_type_year: { workspaceId: string; type: string; year: number } } }) => {
                const k = where.workspaceId_type_year
                const row = sequences.get(key(k.workspaceId, k.type, k.year))
                return row ? { value: row.value } : null
            },
            update: async ({ where }: { where: { workspaceId_type_year: { workspaceId: string; type: string; year: number } } }) => {
                const k = where.workspaceId_type_year
                const sk = key(k.workspaceId, k.type, k.year)
                const row = sequences.get(sk)
                if (!row) throw new Error("Secuencia inexistente")
                row.value += 1
                return { value: row.value }
            },
            upsert: async ({
                where,
                create,
            }: {
                where: { workspaceId_type_year: { workspaceId: string; type: string; year: number } }
                create: { workspaceId: string; type: string; year: number; userId: string; value: number }
            }) => {
                const k = where.workspaceId_type_year
                const sk = key(k.workspaceId, k.type, k.year)
                const existing = sequences.get(sk)
                if (existing) {
                    existing.value += 1
                    return { value: existing.value }
                }
                sequences.set(sk, { ...create })
                return { value: create.value }
            },
        },
        quote: {
            findMany: async ({ where }: { where: { workspaceId: string; quoteNumber: { startsWith: string } } }) =>
                quotes
                    .filter(
                        (q) =>
                            q.workspaceId === where.workspaceId &&
                            q.quoteNumber.startsWith(where.quoteNumber.startsWith)
                    )
                    .map((q) => ({ quoteNumber: q.quoteNumber })),
        },
        invoice: {
            findMany: async ({ where }: { where: { workspaceId: string; invoiceNumber: { startsWith: string } } }) =>
                invoices
                    .filter(
                        (i) =>
                            i.workspaceId === where.workspaceId &&
                            i.invoiceNumber.startsWith(where.invoiceNumber.startsWith)
                    )
                    .map((i) => ({ invoiceNumber: i.invoiceNumber })),
        },
    }

    return { tx: tx as never, sequences }
}

function scopeFor(workspaceId: string, userId = "u1"): TenantScope {
    return { userId, workspaceId, mode: "WORKSPACE" }
}

const june2026 = new Date("2026-06-15T12:00:00.000Z")

describe("numeración por workspace", () => {
    it("asigna cotizaciones independientes a cada workspace", async () => {
        const { tx } = createFakeTx()

        expect(await nextQuoteNumber(tx, scopeFor("w1"), june2026)).toBe("COT-2026-001")
        expect(await nextQuoteNumber(tx, scopeFor("w1"), june2026)).toBe("COT-2026-002")
        expect(await nextQuoteNumber(tx, scopeFor("w2"), june2026)).toBe("COT-2026-001")
    })

    it("arranca por encima del mayor número del propio workspace", async () => {
        const { tx } = createFakeTx({
            quotes: [
                { workspaceId: "w1", quoteNumber: "COT-2026-007" },
                { workspaceId: "w1", quoteNumber: "COT-2026-003" },
                { workspaceId: "w2", quoteNumber: "COT-2026-050" },
            ],
        })

        expect(await nextQuoteNumber(tx, scopeFor("w1"), june2026)).toBe("COT-2026-008")
        expect(await nextQuoteNumber(tx, scopeFor("w2"), june2026)).toBe("COT-2026-051")
    })

    it("guarda la secuencia por workspace y registra al autor en userId", async () => {
        const { tx, sequences } = createFakeTx()

        await nextQuoteNumber(tx, scopeFor("w1", "u-autor"), june2026)

        expect(sequences.get("w1:QUOTE:2026")).toMatchObject({
            workspaceId: "w1",
            type: "QUOTE",
            year: 2026,
            userId: "u-autor",
            value: 1,
        })
    })

    it("numera facturas también de forma independiente por workspace", async () => {
        const { tx } = createFakeTx({
            invoices: [{ workspaceId: "w1", invoiceNumber: "FAC-2026-004" }],
        })

        expect(await nextInvoiceNumber(tx, scopeFor("w1"), june2026)).toBe("FAC-2026-005")
        expect(await nextInvoiceNumber(tx, scopeFor("w2"), june2026)).toBe("FAC-2026-001")
    })
})
