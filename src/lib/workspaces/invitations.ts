import "server-only"
import { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { isE2eMode } from "@/lib/e2e-mode"
import {
    WORKSPACE_AUDIT_ACTIONS,
    recordWorkspaceAudit,
} from "./audit"
import type { WorkspaceActor } from "./guards"
import {
    canChangeMemberRole,
    canInviteRole,
    canRemoveMember,
    canTransferOwnership,
    roleLabel,
    type WorkspaceRole,
} from "./permissions"
import {
    createInvitationToken,
    hashInvitationToken,
    isInvitationTokenShape,
    normalizeEmail,
} from "./invitation-token"
import {
    INVITATION_REJECTION_MESSAGES,
    canAcceptInvitation,
    invitationStatus,
    validateNewInvitation,
} from "./invitation-rules"
import {
    invitationUrl,
    sendWorkspaceInvitationEmail,
} from "./invitation-email"
import {
    buildLimitReachedPayload,
    evaluateResourceLimit,
    type LimitEvaluation,
} from "@/lib/billing/entitlements"
import {
    recordSeatChange,
    resolveWorkspaceSubscription,
} from "@/lib/billing/subscription"
import { checkResourceLimit } from "@/lib/usage"

export interface WorkspaceServiceFailure {
    ok: false
    code: string
    message: string
    status: number
    payload?: unknown
}

export type WorkspaceServiceResult<T = undefined> =
    | { ok: true; data?: T }
    | WorkspaceServiceFailure

function fail(
    code: string,
    message: string,
    status = 400,
    payload?: unknown
): WorkspaceServiceFailure {
    return { ok: false, code, message, status, payload }
}

function emailNotConfigured(): WorkspaceServiceFailure {
    return fail(
        "EMAIL_NOT_CONFIGURED",
        "El envío de correo no está configurado en este entorno.",
        503
    )
}

export interface CreateInvitationInput {
    actor: WorkspaceActor
    email: string
    role: "ADMIN" | "MEMBER"
    ip?: string | null
}

export interface CreatedInvitation {
    id: string
    email: string
    role: WorkspaceRole
    expiresAt: string
    /** Solo en modo E2E: permite completar el flujo sin SMTP real. */
    inviteUrl?: string
}

/**
 * Crea una invitación, la envía y la audita. Si el correo no se puede enviar,
 * la fila se revierte: una invitación que nadie recibió solo estorba.
 */
export async function createInvitation({
    actor,
    email,
    role,
    ip,
}: CreateInvitationInput): Promise<WorkspaceServiceResult<CreatedInvitation>> {
    if (!canInviteRole(actor.role, role)) {
        return fail("FORBIDDEN", "No puedes invitar con ese rol.", 403)
    }

    const normalized = normalizeEmail(email)

    const [workspace, existingMember, pendingInvitations] = await Promise.all([
        prisma.workspace.findUnique({
            where: { id: actor.workspaceId },
            select: { name: true },
        }),
        prisma.membership.findFirst({
            where: {
                workspaceId: actor.workspaceId,
                user: { email: normalized },
            },
            select: { id: true },
        }),
        prisma.invitation.findMany({
            where: { workspaceId: actor.workspaceId, email: normalized },
            select: {
                email: true,
                role: true,
                expiresAt: true,
                acceptedAt: true,
                revokedAt: true,
            },
        }),
    ])

    if (!workspace) {
        return fail("NOT_FOUND", "Workspace no encontrado.", 404)
    }

    const validation = validateNewInvitation({
        actorRole: actor.role,
        email: normalized,
        targetRole: role,
        memberEmails: existingMember ? [normalized] : [],
        pendingInvitations,
    })

    if (!validation.ok) {
        return fail(
            validation.reason,
            INVITATION_REJECTION_MESSAGES[validation.reason],
            validation.reason === "ALREADY_MEMBER" || validation.reason === "ALREADY_INVITED"
                ? 409
                : 400
        )
    }

    const memberLimit = await checkResourceLimit(actor.workspaceId, "members")
    if (!memberLimit.allowed) {
        const payload = buildLimitReachedPayload(memberLimit)
        return fail("LIMIT_REACHED", payload.error, 402, payload)
    }

    const { token, tokenHash, expiresAt } = createInvitationToken()

    const created = await prisma.$transaction(async (tx) => {
        // Permite volver a invitar a quien ya fue invitado antes: limpia las
        // filas caducadas, revocadas o aceptadas de ese mismo correo.
        await tx.invitation.deleteMany({
            where: {
                workspaceId: actor.workspaceId,
                email: normalized,
                OR: [
                    { expiresAt: { lte: new Date() } },
                    { revokedAt: { not: null } },
                    { acceptedAt: { not: null } },
                ],
            },
        })

        return tx.invitation.create({
            data: {
                workspaceId: actor.workspaceId,
                email: normalized,
                role,
                tokenHash,
                invitedById: actor.userId,
                expiresAt,
            },
            select: { id: true, email: true, role: true, expiresAt: true },
        })
    })

    let sent = false
    try {
        sent = await sendWorkspaceInvitationEmail({
            to: normalized,
            workspaceName: workspace.name,
            inviterName: actor.name ?? actor.email,
            inviterEmail: actor.email,
            roleLabel: roleLabel(role),
            token,
            expiresAt,
            senderUserId: actor.userId,
            workspaceId: actor.workspaceId,
        })
    } catch (error) {
        console.error("invitation_email_failed", {
            workspaceId: actor.workspaceId,
            error: error instanceof Error ? error.message : String(error),
        })
    }

    if (!sent) {
        await prisma.invitation
            .delete({ where: { id: created.id } })
            .catch((error) => {
                console.error("invitation_rollback_failed", { id: created.id, error })
            })
        return emailNotConfigured()
    }

    await recordWorkspaceAudit({
        workspaceId: actor.workspaceId,
        actorId: actor.userId,
        actorEmail: actor.email,
        action: WORKSPACE_AUDIT_ACTIONS.MEMBER_INVITED,
        targetEmail: normalized,
        metadata: { role, invitationId: created.id },
        ip,
    })

    return {
        ok: true,
        data: {
            id: created.id,
            email: created.email,
            role: created.role,
            expiresAt: created.expiresAt.toISOString(),
            ...(isE2eMode() ? { inviteUrl: invitationUrl(token) } : {}),
        },
    }
}

export interface ResendInvitationInput {
    actor: WorkspaceActor
    invitationId: string
    ip?: string | null
}

/**
 * Reenvía una invitación regenerando el token y extendiendo la caducidad. Si
 * el envío falla, restaura el token anterior para no invalidar un enlace que
 * el invitado ya pudiera tener.
 */
export async function resendInvitation({
    actor,
    invitationId,
    ip,
}: ResendInvitationInput): Promise<WorkspaceServiceResult<{ inviteUrl?: string }>> {
    const invitation = await prisma.invitation.findFirst({
        where: { id: invitationId, workspaceId: actor.workspaceId },
        select: {
            id: true,
            email: true,
            role: true,
            expiresAt: true,
            acceptedAt: true,
            revokedAt: true,
            workspace: { select: { name: true } },
        },
    })

    if (!invitation) {
        return fail("NOT_FOUND", "Invitación no encontrada.", 404)
    }
    if (!canInviteRole(actor.role, invitation.role)) {
        return fail("FORBIDDEN", "No puedes reenviar esta invitación.", 403)
    }

    const status = invitationStatus(invitation)
    if (status === "ACCEPTED") {
        return fail("ACCEPTED", INVITATION_REJECTION_MESSAGES.ACCEPTED, 409)
    }
    if (status === "REVOKED") {
        return fail("REVOKED", INVITATION_REJECTION_MESSAGES.REVOKED, 409)
    }

    const alreadyMember = await prisma.membership.findFirst({
        where: {
            workspaceId: actor.workspaceId,
            user: { email: invitation.email },
        },
        select: { id: true },
    })
    if (alreadyMember) {
        return fail("ALREADY_MEMBER", INVITATION_REJECTION_MESSAGES.ALREADY_MEMBER, 409)
    }

    const { token, tokenHash, expiresAt } = createInvitationToken()
    // El hash anterior no se seleccionó arriba; se relee solo para el rollback.
    const previousToken = await prisma.invitation.findUnique({
        where: { id: invitation.id },
        select: { tokenHash: true, expiresAt: true },
    })

    await prisma.invitation.update({
        where: { id: invitation.id },
        data: { tokenHash, expiresAt, revokedAt: null },
    })

    let sent = false
    try {
        sent = await sendWorkspaceInvitationEmail({
            to: invitation.email,
            workspaceName: invitation.workspace.name,
            inviterName: actor.name ?? actor.email,
            inviterEmail: actor.email,
            roleLabel: roleLabel(invitation.role),
            token,
            expiresAt,
            senderUserId: actor.userId,
            workspaceId: actor.workspaceId,
        })
    } catch (error) {
        console.error("invitation_resend_email_failed", {
            workspaceId: actor.workspaceId,
            error: error instanceof Error ? error.message : String(error),
        })
    }

    if (!sent) {
        if (previousToken) {
            await prisma.invitation
                .update({
                    where: { id: invitation.id },
                    data: {
                        tokenHash: previousToken.tokenHash,
                        expiresAt: previousToken.expiresAt,
                    },
                })
                .catch((error) => {
                    console.error("invitation_restore_failed", {
                        id: invitation.id,
                        error,
                    })
                })
        }
        return emailNotConfigured()
    }

    await recordWorkspaceAudit({
        workspaceId: actor.workspaceId,
        actorId: actor.userId,
        actorEmail: actor.email,
        action: WORKSPACE_AUDIT_ACTIONS.INVITATION_RESENT,
        targetEmail: invitation.email,
        metadata: { role: invitation.role, invitationId: invitation.id },
        ip,
    })

    return {
        ok: true,
        data: isE2eMode() ? { inviteUrl: invitationUrl(token) } : {},
    }
}

export interface RevokeInvitationInput {
    actor: WorkspaceActor
    invitationId: string
    ip?: string | null
}

export async function revokeInvitation({
    actor,
    invitationId,
    ip,
}: RevokeInvitationInput): Promise<WorkspaceServiceResult> {
    const invitation = await prisma.invitation.findFirst({
        where: { id: invitationId, workspaceId: actor.workspaceId },
        select: {
            id: true,
            email: true,
            role: true,
            expiresAt: true,
            acceptedAt: true,
            revokedAt: true,
        },
    })

    if (!invitation) {
        return fail("NOT_FOUND", "Invitación no encontrada.", 404)
    }
    if (!canInviteRole(actor.role, invitation.role)) {
        return fail("FORBIDDEN", "No puedes revocar esta invitación.", 403)
    }
    if (invitation.acceptedAt) {
        return fail("ACCEPTED", INVITATION_REJECTION_MESSAGES.ACCEPTED, 409)
    }
    if (invitation.revokedAt) {
        return { ok: true }
    }

    await prisma.invitation.update({
        where: { id: invitation.id },
        data: { revokedAt: new Date() },
    })

    await recordWorkspaceAudit({
        workspaceId: actor.workspaceId,
        actorId: actor.userId,
        actorEmail: actor.email,
        action: WORKSPACE_AUDIT_ACTIONS.INVITATION_REVOKED,
        targetEmail: invitation.email,
        metadata: { role: invitation.role, invitationId: invitation.id },
        ip,
    })

    return { ok: true }
}

export interface AcceptInvitationInput {
    token: string
    userId: string
    userEmail: string
    ip?: string | null
}

export interface AcceptedInvitation {
    workspaceId: string
    workspaceName: string
    role: WorkspaceRole
}

/**
 * Consume la invitación de forma atómica y crea la membership. Solo el primer
 * intento válido marca `acceptedAt`; si dos peticiones compiten, una gana y la
 * otra recibe "ya utilizada". La membership es idempotente para no duplicar a
 * quien ya pertenecía al workspace.
 */
export async function acceptInvitation({
    token,
    userId,
    userEmail,
    ip,
}: AcceptInvitationInput): Promise<WorkspaceServiceResult<AcceptedInvitation>> {
    if (!isInvitationTokenShape(token)) {
        return fail("INVALID_TOKEN", "El enlace de invitación no es válido.", 400)
    }

    const invitation = await prisma.invitation.findUnique({
        where: { tokenHash: hashInvitationToken(token) },
        select: {
            id: true,
            workspaceId: true,
            email: true,
            role: true,
            expiresAt: true,
            acceptedAt: true,
            revokedAt: true,
            workspace: { select: { name: true } },
        },
    })

    if (!invitation) {
        return fail("INVALID_TOKEN", "El enlace de invitación no es válido.", 404)
    }

    const check = canAcceptInvitation({ invitation, userEmail })
    if (!check.ok) {
        return fail(
            check.reason,
            INVITATION_REJECTION_MESSAGES[check.reason],
            check.reason === "EMAIL_MISMATCH" ? 403 : 409
        )
    }

    const now = new Date()
    const { effectivePlan } = await resolveWorkspaceSubscription(
        invitation.workspaceId,
        now
    )
    const accepted = await prisma.$transaction(async (tx) => {
        const existingMembership = await tx.membership.findUnique({
            where: {
                workspaceId_userId: {
                    workspaceId: invitation.workspaceId,
                    userId,
                },
            },
            select: { id: true },
        })

        const previousSeats = await tx.membership.count({
            where: { workspaceId: invitation.workspaceId },
        })
        if (!existingMembership) {
            const evaluation = evaluateResourceLimit(
                effectivePlan,
                "members",
                previousSeats
            )
            if (!evaluation.allowed) {
                return { kind: "LIMIT_REACHED" as const, evaluation }
            }
        }

        const consumed = await tx.invitation.updateMany({
            where: {
                id: invitation.id,
                acceptedAt: null,
                revokedAt: null,
                expiresAt: { gt: now },
            },
            data: { acceptedAt: now, acceptedByUserId: userId },
        })

        if (consumed.count !== 1) return null

        await tx.membership.upsert({
            where: {
                workspaceId_userId: {
                    workspaceId: invitation.workspaceId,
                    userId,
                },
            },
            update: {},
            create: {
                workspaceId: invitation.workspaceId,
                userId,
                role: invitation.role,
            },
        })

        if (!existingMembership) {
            await recordSeatChange(tx, {
                workspaceId: invitation.workspaceId,
                previousSeats,
                newSeats: previousSeats + 1,
                actorId: userId,
                actorEmail: userEmail,
                metadata: {
                    reason: "invitation_accepted",
                    role: invitation.role,
                },
            })
        }

        return {
            kind: "ACCEPTED" as const,
            workspaceId: invitation.workspaceId,
            workspaceName: invitation.workspace.name,
        }
    })

    if (!accepted) {
        return fail("ACCEPTED", INVITATION_REJECTION_MESSAGES.ACCEPTED, 409)
    }

    if (accepted.kind === "LIMIT_REACHED") {
        const evaluation: LimitEvaluation = accepted.evaluation
        const payload = buildLimitReachedPayload(evaluation)
        return fail("LIMIT_REACHED", payload.error, 402, payload)
    }

    await recordWorkspaceAudit({
        workspaceId: accepted.workspaceId,
        actorId: userId,
        actorEmail: userEmail,
        action: WORKSPACE_AUDIT_ACTIONS.INVITATION_ACCEPTED,
        targetUserId: userId,
        targetEmail: invitation.email,
        metadata: { role: invitation.role },
        ip,
    })

    return {
        ok: true,
        data: {
            workspaceId: accepted.workspaceId,
            workspaceName: accepted.workspaceName,
            role: invitation.role,
        },
    }
}

export interface ChangeMemberRoleInput {
    actor: WorkspaceActor
    membershipId: string
    role: "ADMIN" | "MEMBER"
    ip?: string | null
}

export async function changeMemberRole({
    actor,
    membershipId,
    role,
    ip,
}: ChangeMemberRoleInput): Promise<WorkspaceServiceResult> {
    const membership = await prisma.membership.findFirst({
        where: { id: membershipId, workspaceId: actor.workspaceId },
        select: {
            id: true,
            role: true,
            userId: true,
            user: { select: { email: true } },
        },
    })

    if (!membership) {
        return fail("NOT_FOUND", "Miembro no encontrado.", 404)
    }

    if (
        !canChangeMemberRole({
            actorRole: actor.role,
            actorUserId: actor.userId,
            targetUserId: membership.userId,
            currentRole: membership.role,
            nextRole: role,
        })
    ) {
        return fail("FORBIDDEN", "No puedes cambiar el rol de este miembro.", 403)
    }

    if (membership.role === role) {
        return { ok: true }
    }

    await prisma.membership.update({
        where: { id: membership.id },
        data: { role },
    })

    await recordWorkspaceAudit({
        workspaceId: actor.workspaceId,
        actorId: actor.userId,
        actorEmail: actor.email,
        action: WORKSPACE_AUDIT_ACTIONS.MEMBER_ROLE_CHANGED,
        targetUserId: membership.userId,
        targetEmail: membership.user.email,
        metadata: { from: membership.role, to: role },
        ip,
    })

    return { ok: true }
}

export interface RemoveMemberInput {
    actor: WorkspaceActor
    membershipId: string
    ip?: string | null
}

export async function removeMember({
    actor,
    membershipId,
    ip,
}: RemoveMemberInput): Promise<WorkspaceServiceResult> {
    const membership = await prisma.membership.findFirst({
        where: { id: membershipId, workspaceId: actor.workspaceId },
        select: {
            id: true,
            role: true,
            userId: true,
            user: { select: { email: true } },
        },
    })

    if (!membership) {
        return fail("NOT_FOUND", "Miembro no encontrado.", 404)
    }

    if (
        !canRemoveMember({
            actorRole: actor.role,
            actorUserId: actor.userId,
            targetUserId: membership.userId,
            targetRole: membership.role,
        })
    ) {
        return fail("FORBIDDEN", "No puedes expulsar a este miembro.", 403)
    }

    await prisma.$transaction(async (tx) => {
        const previousSeats = await tx.membership.count({
            where: { workspaceId: actor.workspaceId },
        })
        await tx.membership.delete({ where: { id: membership.id } })
        await recordSeatChange(tx, {
            workspaceId: actor.workspaceId,
            previousSeats,
            newSeats: Math.max(0, previousSeats - 1),
            actorId: actor.userId,
            actorEmail: actor.email,
            metadata: {
                reason: "member_removed",
                targetEmail: membership.user.email,
            },
        })
    })

    await recordWorkspaceAudit({
        workspaceId: actor.workspaceId,
        actorId: actor.userId,
        actorEmail: actor.email,
        action: WORKSPACE_AUDIT_ACTIONS.MEMBER_REMOVED,
        targetUserId: membership.userId,
        targetEmail: membership.user.email,
        metadata: { role: membership.role },
        ip,
    })

    return { ok: true }
}

export interface TransferOwnershipServiceInput {
    actor: WorkspaceActor
    membershipId: string
    ip?: string | null
}

/**
 * Transfiere la propiedad en una transacción serializable: el actor pasa a
 * ADMIN y el objetivo a OWNER. Revalida dentro de la transacción para que dos
 * transferencias simultáneas no puedan dejar el workspace sin propietario.
 */
export async function transferOwnership({
    actor,
    membershipId,
    ip,
}: TransferOwnershipServiceInput): Promise<WorkspaceServiceResult> {
    const target = await prisma.membership.findFirst({
        where: { id: membershipId, workspaceId: actor.workspaceId },
        select: {
            id: true,
            role: true,
            userId: true,
            user: { select: { email: true } },
        },
    })

    if (!target) {
        return fail("NOT_FOUND", "Miembro no encontrado.", 404)
    }

    const owners = await prisma.membership.count({
        where: { workspaceId: actor.workspaceId, role: "OWNER" },
    })

    if (
        !canTransferOwnership({
            actorRole: actor.role,
            actorUserId: actor.userId,
            targetUserId: target.userId,
            targetRole: target.role,
            ownerCount: owners,
        })
    ) {
        return fail("FORBIDDEN", "No puedes transferir la propiedad a este miembro.", 403)
    }

    const transferred = await prisma.$transaction(
        async (tx) => {
            const actorMembership = await tx.membership.findUnique({
                where: {
                    workspaceId_userId: {
                        workspaceId: actor.workspaceId,
                        userId: actor.userId,
                    },
                },
                select: { id: true, role: true },
            })

            if (!actorMembership || actorMembership.role !== "OWNER") return false

            const targetRow = await tx.membership.findUnique({
                where: { id: target.id },
                select: { role: true },
            })
            if (!targetRow || targetRow.role === "OWNER") return false

            await tx.membership.update({
                where: { id: actorMembership.id },
                data: { role: "ADMIN" },
            })
            await tx.membership.update({
                where: { id: target.id },
                data: { role: "OWNER" },
            })
            return true
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
    )

    if (!transferred) {
        return fail(
            "CONFLICT",
            "La propiedad cambió mientras se procesaba la solicitud. Intenta nuevamente.",
            409
        )
    }

    await recordWorkspaceAudit({
        workspaceId: actor.workspaceId,
        actorId: actor.userId,
        actorEmail: actor.email,
        action: WORKSPACE_AUDIT_ACTIONS.OWNERSHIP_TRANSFERRED,
        targetUserId: target.userId,
        targetEmail: target.user.email,
        metadata: { previousOwner: actor.email, newOwner: target.user.email },
        ip,
    })

    return { ok: true }
}
