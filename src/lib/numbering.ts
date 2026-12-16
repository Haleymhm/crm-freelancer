import type { Prisma } from "@prisma/client"
import type { TenantScope } from "@/lib/workspaces/scope"

export type DocumentKind = "QUOTE" | "INVOICE"

const PREFIXES: Record<DocumentKind, string> = {
    QUOTE: "COT",
    INVOICE: "FAC",
}

/**
 * Extrae la parte numérica de un número de documento (COT-2026-001 -> 1).
 * Devuelve 0 si el formato no es reconocido.
 */
export function parseDocumentSequence(documentNumber: string): number {
    const match = /-(\d+)$/.exec(documentNumber)
    if (!match) return 0
    const parsed = Number.parseInt(match[1], 10)
    return Number.isFinite(parsed) ? parsed : 0
}

/**
 * Formatea un número de documento con el prefijo del tipo y año.
 * Ejemplo: COT-2026-001, FAC-2026-014.
 */
export function formatDocumentNumber(kind: DocumentKind, year: number, sequence: number): string {
    return `${PREFIXES[kind]}-${year}-${String(sequence).padStart(3, "0")}`
}

type AllocateOptions = {
    scope: TenantScope
    kind: DocumentKind
    year: number
    /** Carga perezosa de los números ya existentes del workspace para ese tipo y año. */
    getExistingNumbers: () => Promise<string[]>
}

/**
 * Reserva de forma atómica el siguiente número de la secuencia.
 *
 * La tabla document_sequences tiene una fila por workspace, tipo y año, y el
 * incremento se hace con una operación atómica de PostgreSQL. Así dos miembros
 * del mismo workspace (o dos peticiones simultáneas) nunca reciben el mismo
 * número. El usuario que reserva queda como autor de la fila (`userId`), pero
 * la identidad de la secuencia es el workspace.
 */
async function allocateNumber(
    tx: Prisma.TransactionClient,
    { scope, kind, year, getExistingNumbers }: AllocateOptions
): Promise<number> {
    const key = { workspaceId: scope.workspaceId, type: kind, year }

    const current = await tx.documentSequence.findUnique({
        where: { workspaceId_type_year: key },
        select: { value: true },
    })

    if (current) {
        const updated = await tx.documentSequence.update({
            where: { workspaceId_type_year: key },
            data: { value: { increment: 1 } },
            select: { value: true },
        })
        return updated.value
    }

    // Primera vez que este workspace numera ese tipo/año: arrancar por encima
    // del mayor número ya existente para no reutilizar números históricos.
    const existingNumbers = await getExistingNumbers()
    const highestExisting = existingNumbers.reduce(
        (max, number) => Math.max(max, parseDocumentSequence(number)),
        0
    )

    // upsert atómico: si otra petición creó la fila mientras tanto, incrementa
    // la suya en lugar de fallar por la restricción única.
    const allocated = await tx.documentSequence.upsert({
        where: { workspaceId_type_year: key },
        create: { ...key, userId: scope.userId, value: highestExisting + 1 },
        update: { value: { increment: 1 } },
        select: { value: true },
    })

    return allocated.value
}

/**
 * Genera el siguiente número de cotización del workspace (COT-YYYY-NNN).
 * Debe llamarse dentro de la misma transacción que crea la cotización.
 */
export async function nextQuoteNumber(
    tx: Prisma.TransactionClient,
    scope: TenantScope,
    date: Date = new Date()
): Promise<string> {
    const year = date.getFullYear()
    const prefix = `${PREFIXES.QUOTE}-${year}-`

    const sequence = await allocateNumber(tx, {
        scope,
        kind: "QUOTE",
        year,
        getExistingNumbers: async () => {
            const existing = await tx.quote.findMany({
                where: {
                    workspaceId: scope.workspaceId,
                    quoteNumber: { startsWith: prefix },
                },
                select: { quoteNumber: true },
            })
            return existing.map((quote) => quote.quoteNumber)
        },
    })

    return formatDocumentNumber("QUOTE", year, sequence)
}

/**
 * Genera el siguiente número de factura del workspace (FAC-YYYY-NNN).
 * Debe llamarse dentro de la misma transacción que crea la factura.
 */
export async function nextInvoiceNumber(
    tx: Prisma.TransactionClient,
    scope: TenantScope,
    date: Date = new Date()
): Promise<string> {
    const year = date.getFullYear()
    const prefix = `${PREFIXES.INVOICE}-${year}-`

    const sequence = await allocateNumber(tx, {
        scope,
        kind: "INVOICE",
        year,
        getExistingNumbers: async () => {
            const existing = await tx.invoice.findMany({
                where: {
                    workspaceId: scope.workspaceId,
                    invoiceNumber: { startsWith: prefix },
                },
                select: { invoiceNumber: true },
            })
            return existing.map((invoice) => invoice.invoiceNumber)
        },
    })

    return formatDocumentNumber("INVOICE", year, sequence)
}
