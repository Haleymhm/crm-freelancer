import { describe, expect, it } from "vitest"
import { csvCell, toCsv } from "@/lib/reports/csv"

describe("csvCell", () => {
    it("escapa comas, comillas y saltos de línea", () => {
        expect(csvCell('Hola, "mundo"')).toBe('"Hola, ""mundo"""')
        expect(csvCell("linea1\nlinea2")).toBe('"linea1\nlinea2"')
    })

    it("neutraliza fórmulas al inicio de una celda", () => {
        expect(csvCell("=SUM(A1:A2)")).toBe("'=SUM(A1:A2)")
        expect(csvCell("+34 600")).toBe("'+34 600")
        expect(csvCell("@usuario")).toBe("'@usuario")
        expect(csvCell("-10")).toBe("'-10")
    })

    it("convierte null y undefined en cadena vacía", () => {
        expect(csvCell(null)).toBe("")
        expect(csvCell(undefined)).toBe("")
    })
})

describe("toCsv", () => {
    it("incluye BOM, cabeceras y filas con CRLF", () => {
        const result = toCsv(["Nombre", "Total"], [["Ana", 10]])
        expect(result).toBe("\uFEFFNombre,Total\r\nAna,10")
    })
})
