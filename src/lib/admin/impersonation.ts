import "server-only"
import type { AdminImpersonation } from "@prisma/client"
import type { ImpersonationSessionInfo } from "@/types/next-auth"
import { prisma } from "@/lib/prisma"
import { ADMIN_AUDIT_ACTIONS, recordAdminAudit } from "@/lib/admin/audit"

/** Duración máxima de una sesión de impersonación. */
export const IMPERSONATION_DURATION_MINUTES = 30

interface ImpersonationActor {
    userId: string
    email: string
}

interface ImpersonationTarget {
    id: string
    email: string
    name: string | null
}

/**
 * Cierra las impersonaciones vencidas del actor y las deja auditadas. Se llama
 * al entrar al backoffice para que ninguna fila quede abierta para siempre.
 */
export async function closeExpiredImpersonations(actorId: string): Promise<void> {
    const now = new Date()
    const expired = await prisma.adminImpersonation.findMany({
        where: { actorId, endedAt: null, expiresAt: { lte: now } },
        select: {
            id: true,
            actorId: true,
            actorEmail: true,
            targetUserId: true,
            targetEmail: true,
            expiresAt: true,
        },
    })

    for (const row of expired) {
        await prisma.adminImpersonation.update({
            where: { id: row.id },
            data: { endedAt: row.expiresAt, endReason: "expired" },
        })
        await recordAdminAudit({
            actorId: row.actorId,
            actorEmail: row.actorEmail,
            action: ADMIN_AUDIT_ACTIONS.IMPERSONATION_EXPIRED,
            targetUserId: row.targetUserId,
            targetEmail: row.targetEmail,
            metadata: { impersonationId: row.id },
        })
    }
}

/**
 * Abre una sesión de impersonación y devuelve el payload que se guarda en el
 * JWT. La fila en base de datos es la fuente de verdad.
 */
export async function createImpersonation(
    actor: ImpersonationActor,
    target: ImpersonationTarget,
    reason: string,
    ip: string | null
): Promise<ImpersonationSessionInfo> {
    const startedAt = new Date()
    const expiresAt = new Date(
        startedAt.getTime() + IMPERSONATION_DURATION_MINUTES * 60 * 1000
    )

    const row = await prisma.adminImpersonation.create({
        data: {
            actorId: actor.userId,
            actorEmail: actor.email,
            targetUserId: target.id,
            targetEmail: target.email,
            targetName: target.name,
            reason,
            startedAt,
            expiresAt,
        },
    })

    await recordAdminAudit({
        actorId: actor.userId,
        actorEmail: actor.email,
        action: ADMIN_AUDIT_ACTIONS.IMPERSONATION_STARTED,
        targetUserId: target.id,
        targetEmail: target.email,
        metadata: {
            impersonationId: row.id,
            reason,
            expiresAt: expiresAt.toISOString(),
        },
        ip,
    })

    return toSessionInfo(row)
}

/** Cierra la impersonación indicada si pertenece al actor. */
export async function endImpersonation(
    impersonationId: string,
    actorId: string,
    endReason: "manual" | "expired"
): Promise<void> {
    const row = await prisma.adminImpersonation.findUnique({
        where: { id: impersonationId },
    })

    if (!row || row.actorId !== actorId || row.endedAt) return

    const endedAt = new Date()
    await prisma.adminImpersonation.update({
        where: { id: row.id },
        data: { endedAt, endReason },
    })

    await recordAdminAudit({
        actorId: row.actorId,
        actorEmail: row.actorEmail,
        action:
            endReason === "manual"
                ? ADMIN_AUDIT_ACTIONS.IMPERSONATION_ENDED
                : ADMIN_AUDIT_ACTIONS.IMPERSONATION_EXPIRED,
        targetUserId: row.targetUserId,
        targetEmail: row.targetEmail,
        metadata: {
            impersonationId: row.id,
            durationSeconds: Math.max(
                0,
                Math.round((endedAt.getTime() - row.startedAt.getTime()) / 1000)
            ),
        },
    })
}

function toSessionInfo(row: AdminImpersonation): ImpersonationSessionInfo {
    return {
        id: row.id,
        actorId: row.actorId,
        actorEmail: row.actorEmail,
        targetId: row.targetUserId,
        targetEmail: row.targetEmail,
        targetName: row.targetName,
        reason: row.reason,
        startedAt: row.startedAt.getTime(),
        expiresAt: row.expiresAt.getTime(),
    }
}
