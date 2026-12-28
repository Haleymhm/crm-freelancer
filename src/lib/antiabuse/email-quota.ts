import "server-only"
import { prisma } from "@/lib/prisma"
import { ADMIN_AUDIT_ACTIONS, recordAdminAudit } from "@/lib/admin/audit"
import { evaluateResourceLimit, type LimitEvaluation } from "@/lib/billing/entitlements"
import { resolveWorkspaceSubscription } from "@/lib/billing/subscription"
import { getUsageCount } from "@/lib/usage"
import { QUOTA_EMAIL_KINDS } from "@/lib/email/kinds"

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

export type EmailQuotaResult =
    | {
          allowed: true
          reason: "OK"
          used: number
          limit: number
          suspended: false
          emailSendId: string
      }
    | {
          allowed: false
          reason: "DAILY_QUOTA"
          used: number
          limit: number
          suspended: boolean
      }
    | {
          allowed: false
          reason: "PLAN_LIMIT"
          suspended: false
          evaluation: LimitEvaluation
      }

export function emailQuotaErrorMessage(
    quota: Pick<EmailQuotaDecision, "limit" | "used">
): string {
    return `Alcanzaste el límite de ${quota.limit} correos en ${EMAIL_QUOTA_WINDOW_HOURS} horas. La cuenta quedó bloqueada preventivamente; contacta a soporte.`
}

/**
 * Consume una unidad de la cuota de correo. Primero aplica el límite mensual
 * del plan del workspace (402 LIMIT_REACHED si se agotó) y después el techo
 * antiabuso diario de 50 correos por usuario, que suspende la cuenta.
 */
export async function consumeEmailQuota(
    userId: string,
    kind: string,
    recipient: string,
    workspaceId?: string | null
): Promise<EmailQuotaResult> {
    if (workspaceId) {
        const [resolved, usedMonthly] = await Promise.all([
            resolveWorkspaceSubscription(workspaceId),
            getUsageCount(workspaceId, "emails"),
        ])
        const evaluation = evaluateResourceLimit(
            resolved.effectivePlan,
            "emails",
            usedMonthly
        )
        if (!evaluation.allowed) {
            return {
                allowed: false,
                reason: "PLAN_LIMIT",
                suspended: false,
                evaluation,
            }
        }
    }

    const limit = getDailyEmailQuota()
    const since = new Date(
        Date.now() - EMAIL_QUOTA_WINDOW_HOURS * 60 * 60 * 1000
    )

    const used = await prisma.emailSend.count({
        where: {
            userId,
            kind: { in: [...QUOTA_EMAIL_KINDS] },
            createdAt: { gte: since },
        },
    })

    const decision = evaluateEmailQuota(used, limit)
    if (!decision.allowed) {
        await suspendForEmailAbuse(userId, used, limit)
        return {
            allowed: false,
            reason: "DAILY_QUOTA",
            used: decision.used,
            limit: decision.limit,
            suspended: true,
        }
    }

    const emailSend = await prisma.emailSend.create({
        data: {
            userId,
            workspaceId: workspaceId ?? null,
            kind,
            recipient,
            status: "PENDING",
        },
        select: { id: true },
    })

    return {
        allowed: true,
        reason: "OK",
        used: decision.used,
        limit: decision.limit,
        suspended: false,
        emailSendId: emailSend.id,
    }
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
