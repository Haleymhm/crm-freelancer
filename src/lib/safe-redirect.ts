/**
 * Solo se aceptan rutas internas como destino tras login o registro. Evita
 * redirecciones abiertas (`//evil.com`) y esquemas externos.
 */
export function safeCallbackUrl(
    value: string | null | undefined,
    fallback = "/"
): string {
    if (!value) return fallback
    if (!value.startsWith("/")) return fallback
    if (value.startsWith("//") || value.startsWith("/\\")) return fallback
    return value
}
