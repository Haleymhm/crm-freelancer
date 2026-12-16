import "server-only"
import type { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"

export const ADMIN_AUDIT_ACTIONS = {
    USER_VIEWED: "USER_VIEWED",
    USER_PROMOTED: "USER_PROMOTED",
    USER_DEMOTED: "USER_DEMOTED",
    USER_SUSPENDED: "USER_SUSPENDED",
    USER_REACTIVATED: "USER_REACTIVATED",
    SESSIONS_REVOKED: "SESSIONS_REVOKED",
    VERIFICATION_RESENT: "VERIFICATION_RESENT",
    PASSWORD_RESET_LINK: "PASSWORD_RESET_LINK",
    NOTE_ADDED: "NOTE_ADDED",
    IMPERSONATION_STARTED: "IMPERSONATION_STARTED",
    IMPERSONATION_ENDED: "IMPERSONATION_ENDED",
    IMPERSONATION_EXPIRED: "IMPERSONATION_EXPIRED",
    EMAIL_QUOTA_EXCEEDED: "EMAIL_QUOTA_EXCEEDED",
    PLAN_CHANGED: "PLAN_CHANGED",
} as const

export type AdminAuditAction =
    (typeof ADMIN_AUDIT_ACTIONS)[keyof typeof ADMIN_AUDIT_ACTIONS]

interface RecordAdminAuditParams {
    actorId: string | null
    actorEmail: string
    action: AdminAuditAction
    targetUserId?: string | null
    targetEmail?: string | null
    metadata?: Prisma.InputJsonValue | null
    ip?: string | null
}

/**
 * Registra una acción administrativa. Un fallo de auditoría nunca debe tumbar
 * la operación solicitada, pero sí queda en los logs del servidor.
 */
export async function recordAdminAudit({
    actorId,
    actorEmail,
    action,
    targetUserId,
    targetEmail,
    metadata,
    ip,
}: RecordAdminAuditParams): Promise<void> {
    try {
        await prisma.adminAuditLog.create({
            data: {
                actorId: actorId ?? null,
                actorEmail,
                action,
                targetUserId: targetUserId ?? null,
                targetEmail: targetEmail ?? null,
                metadata: metadata ?? undefined,
                ip: ip ?? null,
            },
        })
    } catch (error) {
        console.error("admin_audit_failed", { action, actorEmail, error })
    }
}
