import { createHash, randomBytes } from "node:crypto"

/**
 * Token de invitación: aleatorio, de un solo uso y con caducidad. En base de
 * datos solo se guarda el hash SHA-256; el valor en claro viaja en el correo.
 */

export const INVITATION_TTL_MS = 7 * 24 * 60 * 60 * 1000
export const INVITATION_TOKEN_MIN_LENGTH = 32
export const INVITATION_TOKEN_MAX_LENGTH = 256

export interface GeneratedInvitationToken {
    token: string
    tokenHash: string
    expiresAt: Date
}

export function hashInvitationToken(rawToken: string): string {
    return createHash("sha256").update(rawToken).digest("hex")
}

export function createInvitationToken(now: number = Date.now()): GeneratedInvitationToken {
    const token = randomBytes(32).toString("hex")
    return {
        token,
        tokenHash: hashInvitationToken(token),
        expiresAt: new Date(now + INVITATION_TTL_MS),
    }
}

/** Descarta tokens con formas imposibles antes de tocar la base de datos. */
export function isInvitationTokenShape(
    rawToken: string | null | undefined
): rawToken is string {
    if (!rawToken) return false
    return (
        rawToken.length >= INVITATION_TOKEN_MIN_LENGTH &&
        rawToken.length <= INVITATION_TOKEN_MAX_LENGTH
    )
}

/** Normaliza el correo para comparar invitación y cuenta. */
export function normalizeEmail(email: string): string {
    return email.trim().toLowerCase()
}
