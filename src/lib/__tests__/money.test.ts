import { describe, expect, it } from "vitest"
import {
    calculateLineTotal,
    calculateTotals,
    formatCurrency,
    roundMoney,
} from "@/lib/money"

describe("formatCurrency (CLP)", () => {
    it("formatea pesos chilenos sin decimales", () => {
        expect(formatCurrency(0)).toBe("$0")
        expect(formatCurrency(16)).toBe("$16")
        expect(formatCurrency(116)).toBe("$116")
        expect(formatCurrency(1234)).toBe("$1.234")
        expect(formatCurrency("1234567")).toBe("$1.234.567")
    })

    it("tolera valores no numéricos", () => {
        expect(formatCurrency("abc")).toBe("$0")
    })
})

describe("roundMoney", () => {
    it("redondea a pesos enteros", () => {
        expect(roundMoney(100.4)).toBe(100)
        expect(roundMoney(100.5)).toBe(101)
        expect(roundMoney(100.49)).toBe(100)
        expect(roundMoney(Number.NaN)).toBe(0)
    })
})

describe("calculateTotals", () => {
    it("calcula subtotal, IVA y total en pesos", () => {
        expect(calculateTotals([{ quantity: 2, unitPrice: 50 }], 19)).toEqual({
            subtotal: 100,
            tax: 19,
            total: 119,
        })
    })

    it("redondea cada línea y el impuesto", () => {
        expect(calculateLineTotal(1.5, 33)).toBe(50)
        expect(calculateTotals([{ quantity: 1.5, unitPrice: 33 }], 19)).toEqual({
            subtotal: 50,
            tax: 10,
            total: 60,
        })
    })
})
