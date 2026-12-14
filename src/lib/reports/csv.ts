/**
 * Utilidades de exportación CSV compartidas y testeables.
 * - Escapa comillas, comas y saltos de línea.
 * - Antepone un apóstrofo a valores que empiezan por = + - @ para evitar
 *   inyección de fórmulas al abrir el archivo en hojas de cálculo.
 * - Añade BOM para que Excel respete los acentos.
 */

export function csvCell(value: unknown): string {
    let text = value === null || value === undefined ? "" : String(value)

    if (typeof value === "string" && /^[=+\-@]/.test(text)) {
        text = `'${text}`
    }

    if (/[",\r\n]/.test(text)) {
        return `"${text.replace(/"/g, '""')}"`
    }

    return text
}

export function toCsv(headers: string[], rows: unknown[][]): string {
    const lines = [headers, ...rows].map((row) => row.map(csvCell).join(","))
    return `\uFEFF${lines.join("\r\n")}`
}
