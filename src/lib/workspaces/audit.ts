import "server-only"
import type { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"

/**
 * Auditoría de la composición de un workspace. Es deliberadamente distinta de
 * `AdminAuditLog`: aquí se responde quién invitó, cambió roles o transfirió la
 * propiedad de un tenant, no qué hizo el staff con una cuenta.
 */

export const WORKSPACE_AUDIT_ACTIONS = {
    MEMBER_INVITED: "MEMBER_INVITED",
    INVITATION_RESENT: "INVITATION_RESENT",
    INVITATION_REVOKED: "INVITATION_REVOKED",
    INVITATION_ACCEPTED: "INVITATION_ACCEPTED",
    MEMBER_ROLE_CHANGED: "MEMBER_ROLE_CHANGED",
    MEMBER_REMOVED: "MEMBER_REMOVED",
    OWNERSHIP_TRANSFERRED: "OWNERSHIP_TRANSFERRED",
    EMAIL_CONFIG_UPDATED: "EMAIL_CONFIG_UPDATED",
    EMAIL_CONFIG_TESTED: "EMAIL_CONFIG_TESTED",
    EMAIL_CONFIG_REMOVED: "EMAIL_CONFIG_REMOVED",
} as const

export type WorkspaceAuditAction =
    (typeof WORKSPACE_AUDIT_ACTIONS)[keyof typeof WORKSPACE_AUDIT_ACTIONS]

interface RecordWorkspaceAuditParams {
    workspaceId: string
    actorId: string | null
    actorEmail: string
    action: WorkspaceAuditAction
    targetUserId?: string | null
    targetEmail?: string | null
    metadata?: Prisma.InputJsonValue | null
    ip?: string | null
}

/**
 * Registra una acción del equipo. Un fallo de auditoría nunca debe tumbar la
 * operación solicitada, pero queda en los logs del servidor.
 */
export async function recordWorkspaceAudit({
    workspaceId,
    actorId,
    actorEmail,
    action,
    targetUserId,
    targetEmail,
    metadata,
    ip,
}: RecordWorkspaceAuditParams): Promise<void> {
    try {
        await prisma.workspaceAuditLog.create({
            data: {
                workspaceId,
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
        console.error("workspace_audit_failed", { action, workspaceId, actorEmail, error })
    }
}
