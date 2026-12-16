import { describe, expect, it } from "vitest"
import { clientSchema } from "@/lib/validations/client"
import { createDealSchema } from "@/lib/validations/deal"
import { createInvoiceSchema } from "@/lib/validations/invoice"
import { createQuoteSchema } from "@/lib/validations/quote"

describe("clientSchema", () => {
    it("normaliza el email a minúsculas", () => {
        const parsed = clientSchema.parse({
            type: "PERSONA",
            name: "Ana",
            email: "Ana@Example.COM",
        })
        expect(parsed.email).toBe("ana@example.com")
    })

    it("rechaza URLs con esquemas peligrosos", () => {
        const result = clientSchema.safeParse({
            type: "EMPRESA",
            name: "ACME",
            website: "javascript:alert(1)",
        })
        expect(result.success).toBe(false)
    })

    it("acepta URLs http y https", () => {
        expect(
            clientSchema.safeParse({
                type: "EMPRESA",
                name: "ACME",
                website: "https://acme.test",
            }).success
        ).toBe(true)
    })
})

describe("createDealSchema", () => {
    it("convierte el valor numérico y exige una etapa válida", () => {
        const parsed = createDealSchema.parse({
            title: "Proyecto",
            value: "1500",
            stage: "NEGOCIACION",
        })
        expect(parsed.value).toBe(1500)
        expect(parsed.stage).toBe("NEGOCIACION")
    })

    it("rechaza etapas desconocidas, valores negativos y montos con decimales", () => {
        expect(
            createDealSchema.safeParse({ title: "X", value: 10, stage: "INVENTADA" }).success
        ).toBe(false)
        expect(
            createDealSchema.safeParse({ title: "X", value: -1, stage: "PROSPECTO" }).success
        ).toBe(false)
        expect(
            createDealSchema.safeParse({ title: "X", value: "1500.50", stage: "PROSPECTO" }).success
        ).toBe(false)
    })
})

describe("createQuoteSchema", () => {
    const item = { description: "Diseño", quantity: 1, unitPrice: 100, total: 100 }

    it("aplica taxRate 19 por defecto y exige al menos un ítem", () => {
        const parsed = createQuoteSchema.parse({ dealId: "deal-1", items: [item] })
        expect(parsed.taxRate).toBe(19)
        expect(createQuoteSchema.safeParse({ dealId: "deal-1", items: [] }).success).toBe(false)
    })

    it("limita la tasa de impuesto a 0..100", () => {
        expect(
            createQuoteSchema.safeParse({ dealId: "deal-1", items: [item], taxRate: 101 }).success
        ).toBe(false)
    })
})

describe("createInvoiceSchema", () => {
    const item = { description: "Diseño", quantity: 1, unitPrice: 100, total: 100 }

    it("solo permite crear facturas PENDIENTE", () => {
        const base = { dealId: "deal-1", items: [item], dueDate: "2026-06-30" }
        expect(createInvoiceSchema.parse(base).status).toBe("PENDIENTE")
        expect(createInvoiceSchema.safeParse({ ...base, status: "PAGADA" }).success).toBe(false)
    })
})
