/**
 * Tipos de envío que consumen cuota del plan y de la cuota antiabuso diaria.
 * Los correos de autenticación e invitaciones se registran para trazabilidad,
 * pero no descuentan cupo del workspace ni del usuario.
 */
export const QUOTA_EMAIL_KINDS = ["quote", "invoice", "manual", "test"] as const

export type QuotaEmailKind = (typeof QUOTA_EMAIL_KINDS)[number]

export function isQuotaEmailKind(kind: string): kind is QuotaEmailKind {
    return (QUOTA_EMAIL_KINDS as readonly string[]).includes(kind)
}

/**
 * Correos de autenticación: salen siempre con la configuración de plataforma,
 * aunque el usuario pertenezca a un workspace con correo propio.
 */
export const AUTH_EMAIL_KINDS = [
    "auth_verification",
    "auth_password_reset",
    "auth_welcome",
] as const

export type AuthEmailKind = (typeof AUTH_EMAIL_KINDS)[number]

export function isAuthEmailKind(kind: string): kind is AuthEmailKind {
    return (AUTH_EMAIL_KINDS as readonly string[]).includes(kind)
}

/** Tipos de negocio que pueden usar la configuración propia del workspace. */
export const BUSINESS_EMAIL_KINDS = [
    "invitation",
    "quote",
    "invoice",
    "manual",
    "test",
] as const

export type BusinessEmailKind = (typeof BUSINESS_EMAIL_KINDS)[number]
