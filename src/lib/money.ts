/**
 * Configuración monetaria única del CRM.
 *
 * El producto opera en pesos chilenos (CLP), que no tienen fracción: todos los
 * importes se redondean a pesos enteros antes de persistirse o mostrarse.
 */
export const CURRENCY = "CLP"
export const LOCALE = "es-CL"

/** Redondea un importe a pesos enteros (half-up) y normaliza el -0. */
export function roundMoney(value: number): number {
    if (!Number.isFinite(value)) return 0
    const rounded = Math.round(value)
    return Object.is(rounded, -0) ? 0 : rounded
}

/** Formatea un importe en pesos chilenos, sin decimales. */
export function formatCurrency(amount: number | string): string {
    const value = Number(amount)
    return new Intl.NumberFormat(LOCALE, {
        style: "currency",
        currency: CURRENCY,
        maximumFractionDigits: 0,
    }).format(Number.isFinite(value) ? value : 0)
}

/** Total de una línea, redondeado a pesos. */
export function calculateLineTotal(quantity: number, unitPrice: number): number {
    return roundMoney((Number(quantity) || 0) * (Number(unitPrice) || 0))
}

/**
 * Calcula subtotal, impuesto y total a partir de las líneas.
 *
 * Cada línea se redondea a pesos antes de sumar y el impuesto también, para
 * que el importe persistido coincida con lo que se muestra en la UI y el PDF.
 */
export function calculateTotals(
    items: { quantity: number; unitPrice: number }[],
    taxRate: number
): { subtotal: number; tax: number; total: number } {
    const subtotal = items.reduce(
        (sum, item) => sum + calculateLineTotal(item.quantity, item.unitPrice),
        0
    )
    const tax = roundMoney(subtotal * ((Number(taxRate) || 0) / 100))
    return { subtotal, tax, total: subtotal + tax }
}
