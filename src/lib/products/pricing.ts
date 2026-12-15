export type ProductPriceMode = "NET" | "GROSS"

/** Redondea importes a dos decimales evitando errores de coma flotante. */
export function roundMoney(value: number): number {
    return Math.round((value + Number.EPSILON) * 100) / 100
}

/** Convierte el precio capturado al importe neto que se persiste. */
export function netPriceFromInput(
    unitPrice: number,
    taxRate: number,
    mode: ProductPriceMode
): number {
    if (mode === "NET") return roundMoney(unitPrice)
    if (taxRate === -100) return 0
    return roundMoney(unitPrice / (1 + taxRate / 100))
}

/** Deriva el precio con IVA a partir del importe neto persistido. */
export function grossPriceFromNet(unitPrice: number, taxRate: number): number {
    return roundMoney(unitPrice * (1 + taxRate / 100))
}
