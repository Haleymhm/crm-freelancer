import { describe, expect, it } from "vitest"
import { hasRange, parseDateRange, rangeWhere } from "@/lib/reports/range"

describe("parseDateRange", () => {
    it("convierte el rango a inicio y fin de día en UTC", () => {
        const range = parseDateRange("2026-01-01", "2026-01-31")
        expect(range.from?.toISOString()).toBe("2026-01-01T00:00:00.000Z")
        expect(range.to?.toISOString()).toBe("2026-01-31T23:59:59.999Z")
    })

    it("ignora fechas con formato inválido", () => {
        const range = parseDateRange("01/01/2026", "no-es-fecha")
        expect(range.from).toBeNull()
        expect(range.to).toBeNull()
    })

    it("intercambia el rango si llega invertido", () => {
        const range = parseDateRange("2026-02-01", "2026-01-01")
        expect(range.from?.toISOString()).toBe("2026-01-01T00:00:00.000Z")
        expect(range.to?.toISOString()).toBe("2026-02-01T23:59:59.999Z")
    })
})

describe("rangeWhere / hasRange", () => {
    it("devuelve undefined cuando no hay rango", () => {
        const range = parseDateRange(null, null)
        expect(hasRange(range)).toBe(false)
        expect(rangeWhere(range)).toBeUndefined()
    })

    it("construye los límites gte/lte disponibles", () => {
        expect(rangeWhere(parseDateRange("2026-01-01", null))).toEqual({
            gte: new Date("2026-01-01T00:00:00.000Z"),
        })
        expect(rangeWhere(parseDateRange(null, "2026-01-31"))).toEqual({
            lte: new Date("2026-01-31T23:59:59.999Z"),
        })
    })
})
