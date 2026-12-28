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
