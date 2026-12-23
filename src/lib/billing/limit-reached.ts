import type { LimitReachedPayload } from "./entitlements"

/**
 * Reconoce el cuerpo uniforme `402 LIMIT_REACHED` en respuestas de API o
 * server actions para que la UI muestre un aviso con CTA en vez de texto crudo.
 */
export function parseLimitReached(value: unknown): LimitReachedPayload | null {
    if (!value || typeof value !== "object") return null
    const payload = value as Record<string, unknown>
    if (payload.code !== "LIMIT_REACHED") return null
    if (typeof payload.error !== "string") return null
    if (typeof payload.resource !== "string") return null
    if (typeof payload.plan !== "string") return null
    if (typeof payload.limit !== "number" || typeof payload.used !== "number") {
        return null
    }
    const cta = payload.cta
    if (!cta || typeof cta !== "object") return null
    const ctaValue = cta as Record<string, unknown>
    if (typeof ctaValue.label !== "string" || typeof ctaValue.href !== "string") {
        return null
    }
    return payload as unknown as LimitReachedPayload
}

export async function readLimitReached(
    response: Response,
    body?: unknown
): Promise<LimitReachedPayload | null> {
    if (response.status !== 402) return null
    const payload = body ?? (await response.json().catch(() => null))
    return parseLimitReached(payload)
}
