import { describe, expect, it } from "vitest"
import { isInvoiceOverdue } from "@/lib/invoices/status"

const now = new Date("2026-06-15T10:00:00.000Z")

describe("isInvoiceOverdue", () => {
    it("marca vencida una factura pendiente con fecha anterior a hoy", () => {
        expect(isInvoiceOverdue("2026-06-14T12:00:00.000Z", "PENDIENTE", now)).toBe(true)
    })

    it("no marca vencida una factura que vence hoy", () => {
        expect(isInvoiceOverdue("2026-06-15T00:00:00.000Z", "PENDIENTE", now)).toBe(false)
    })

    it("ignora facturas que no están pendientes", () => {
        expect(isInvoiceOverdue("2026-06-01T12:00:00.000Z", "PAGADA", now)).toBe(false)
        expect(isInvoiceOverdue("2026-06-01T12:00:00.000Z", "CANCELADA", now)).toBe(false)
    })

    it("acepta Date y string", () => {
        expect(isInvoiceOverdue(new Date("2026-06-14T12:00:00.000Z"), "PENDIENTE", now)).toBe(
            true
        )
    })
})
