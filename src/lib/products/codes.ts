/** Prefijo de los códigos sugeridos automáticamente para el catálogo. */
export const PRODUCT_CODE_PREFIX = "PROD-"

const PRODUCT_CODE_SEQUENCE = /^PROD-(\d+)$/i

/** Normaliza el código para que las comparaciones no dependan de mayúsculas. */
export function normalizeProductCode(code: string): string {
    return code.trim().toUpperCase()
}

/**
 * Sugiere el siguiente código consecutivo del usuario.
 *
 * Considera también los productos archivados porque el código sigue reservado
 * mientras el producto exista en la base de datos.
 */
export function nextProductCode(existingCodes: string[]): string {
    const highestSequence = existingCodes.reduce((highest, code) => {
        const match = PRODUCT_CODE_SEQUENCE.exec(code.trim())
        if (!match) return highest

        const sequence = Number.parseInt(match[1], 10)
        return Number.isSafeInteger(sequence) ? Math.max(highest, sequence) : highest
    }, 0)

    return `${PRODUCT_CODE_PREFIX}${String(highestSequence + 1).padStart(3, "0")}`
}
