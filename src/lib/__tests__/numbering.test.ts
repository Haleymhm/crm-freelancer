import { describe, expect, it } from "vitest"
import { formatDocumentNumber, parseDocumentSequence } from "@/lib/numbering"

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
