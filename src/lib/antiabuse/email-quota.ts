import "server-only"
import { prisma } from "@/lib/prisma"
import { ADMIN_AUDIT_ACTIONS, recordAdminAudit } from "@/lib/admin/audit"

export const EMAIL_QUOTA_WINDOW_HOURS = 24
export const DEFAULT_DAILY_EMAIL_QUOTA = 50

/** Cuota diaria configurable por entorno (EMAIL_DAILY_QUOTA). */
export function getDailyEmailQuota(): number {
    const raw = Number(process.env.EMAIL_DAILY_QUOTA)
    if (Number.isFinite(raw) && raw > 0) return Math.floor(raw)
    return DEFAULT_DAILY_EMAIL_QUOTA
}

export interface EmailQuotaDecision {
    allowed: boolean
    used: number
    limit: number
}

/** Regla pura para poder probarla sin base de datos. */
export function evaluateEmailQuota(used: number, limit: number): EmailQuotaDecision {
    return { allowed: used < limit, used, limit }
}

export interface EmailQuotaResult extends EmailQuotaDecision {
    suspended: boolean
}

export function emailQuotaErrorMessage(quota: EmailQuotaDecision): string {
    return `Alcanzaste el límite de ${quota.limit} correos en ${EMAIL_QUOTA_WINDOW_HOURS} horas. La cuenta quedó bloqueada preventivamente; contacta a soporte.`
}

/**
 * Consume una unidad de la cuota de correo de la cuenta. Si ya se agotó, la
 * cuenta se suspende de forma automática y se audita la decisión.
 */
export async function consumeEmailQuota(
    userId: string,
    kind: string,
    recipient: string
): Promise<EmailQuotaResult> {
    const limit = getDailyEmailQuota()
    const since = new Date(
        Date.now() - EMAIL_QUOTA_WINDOW_HOURS * 60 * 60 * 1000
    )

    const used = await prisma.emailSend.count({
        where: { userId, createdAt: { gte: since } },
    })

    const decision = evaluateEmailQuota(used, limit)
    if (!decision.allowed) {
        await suspendForEmailAbuse(userId, used, limit)
        return { ...decision, suspended: true }
    }

    await prisma.emailSend.create({
        data: { userId, kind, recipient },
    })

    return { ...decision, suspended: false }
}

async function suspendForEmailAbuse(
    userId: string,
    used: number,
    limit: number
): Promise<void> {
    const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { email: true, suspendedAt: true },
    })
    if (!user || user.suspendedAt) return

    await prisma.user.update({
        where: { id: userId },
        data: {
            suspendedAt: new Date(),
            suspensionReason: `Límite diario de correo excedido (${limit} en ${EMAIL_QUOTA_WINDOW_HOURS} h)`,
            // Invalida las sesiones activas de la cuenta.
            tokenVersion: { increment: 1 },
        },
    })

    await recordAdminAudit({
        actorId: null,
        actorEmail: "sistema",
        action: ADMIN_AUDIT_ACTIONS.EMAIL_QUOTA_EXCEEDED,
        targetUserId: userId,
        targetEmail: user.email,
        metadata: {
            used,
            limit,
            windowHours: EMAIL_QUOTA_WINDOW_HOURS,
        },
    })
}
