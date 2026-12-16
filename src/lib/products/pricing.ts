import { roundMoney } from "@/lib/money"

export type ProductPriceMode = "NET" | "GROSS"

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
