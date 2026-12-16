import "server-only"
import { prisma } from "@/lib/prisma"
import {
    canChangeMemberRole,
    canInviteRole,
    canRemoveMember,
    canTransferOwnership,
    countOwners,
    roleLabel,
    type WorkspaceRole,
} from "./permissions"
import {
    invitationStatus,
    type InvitationStatus,
} from "./invitation-rules"
import {
    hashInvitationToken,
    isInvitationTokenShape,
} from "./invitation-token"
import type { WorkspaceActor } from "./guards"
import type {
    TeamInvitationDTO,
    TeamMemberDTO,
    WorkspaceAuditDTO,
} from "@/types/workspace"

interface RawMember {
    id: string
    role: WorkspaceRole
    createdAt: Date
    user: { id: string; name: string | null; email: string }
}

/**
 * Miembros del workspace con las acciones que el actor puede ejecutar sobre
 * cada uno. La UI no decide permisos: recibe los booleanos ya calculados.
 */
export async function listTeamMembers(
    actor: WorkspaceActor
): Promise<TeamMemberDTO[]> {
    const members = await prisma.membership.findMany({
        where: { workspaceId: actor.workspaceId },
        select: {
            id: true,
            role: true,
            createdAt: true,
            user: { select: { id: true, name: true, email: true } },
        },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    })

    const ownerCount = countOwners(members)

    return members.map((member: RawMember) => {
        const isSelf = member.user.id === actor.userId
        return {
            membershipId: member.id,
            userId: member.user.id,
            name: member.user.name,
            email: member.user.email,
            role: member.role,
            joinedAt: member.createdAt.toISOString(),
            isSelf,
            canChangeRole:
                canChangeMemberRole({
                    actorRole: actor.role,
                    actorUserId: actor.userId,
                    targetUserId: member.user.id,
                    currentRole: member.role,
                    nextRole: member.role === "ADMIN" ? "MEMBER" : "ADMIN",
                }) && member.role !== "OWNER",
            canRemove: canRemoveMember({
                actorRole: actor.role,
                actorUserId: actor.userId,
                targetUserId: member.user.id,
                targetRole: member.role,
            }),
            canTransferOwnership: canTransferOwnership({
                actorRole: actor.role,
                actorUserId: actor.userId,
                targetUserId: member.user.id,
                targetRole: member.role,
                ownerCount,
            }),
        }
    })
}

/** Invitaciones del workspace, incluidas las expiradas y revocadas. */
export async function listWorkspaceInvitations(
    actor: WorkspaceActor
): Promise<TeamInvitationDTO[]> {
    const invitations = await prisma.invitation.findMany({
        where: { workspaceId: actor.workspaceId },
        select: {
            id: true,
            email: true,
            role: true,
            createdAt: true,
            expiresAt: true,
            acceptedAt: true,
            revokedAt: true,
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 50,
    })

    return invitations.map((invitation) => {
        const status = invitationStatus(invitation)
        return {
            id: invitation.id,
            email: invitation.email,
            role: invitation.role,
            status,
            createdAt: invitation.createdAt.toISOString(),
            expiresAt: invitation.expiresAt.toISOString(),
            canManage:
                canInviteRole(actor.role, invitation.role) &&
                (status === "PENDING" || status === "EXPIRED"),
        }
    })
}

/** Actividad reciente del workspace para la sección de auditoría. */
export async function listWorkspaceAudit(
    workspaceId: string,
    limit = 20
): Promise<WorkspaceAuditDTO[]> {
    const rows = await prisma.workspaceAuditLog.findMany({
        where: { workspaceId },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: limit,
        select: {
            id: true,
            action: true,
            actorEmail: true,
            targetEmail: true,
            metadata: true,
            createdAt: true,
        },
    })

    return rows.map((row) => ({
        id: row.id,
        action: row.action,
        actorEmail: row.actorEmail,
        targetEmail: row.targetEmail,
        metadata:
            row.metadata && typeof row.metadata === "object" && !Array.isArray(row.metadata)
                ? (row.metadata as Record<string, unknown>)
                : null,
        createdAt: row.createdAt.toISOString(),
    }))
}

export interface InvitationPreview {
    workspaceName: string
    inviterName: string
    email: string
    role: WorkspaceRole
    roleLabel: string
    expiresAt: string
    status: InvitationStatus
}

/** Vista pública de una invitación para la página de aceptación. */
export async function getInvitationPreview(
    rawToken: string | null | undefined
): Promise<InvitationPreview | null> {
    if (!isInvitationTokenShape(rawToken)) return null

    const invitation = await prisma.invitation.findUnique({
        where: { tokenHash: hashInvitationToken(rawToken) },
        select: {
            email: true,
            role: true,
            expiresAt: true,
            acceptedAt: true,
            revokedAt: true,
            workspace: { select: { name: true } },
            invitedBy: { select: { name: true, email: true } },
        },
    })

    if (!invitation) return null

    return {
        workspaceName: invitation.workspace.name,
        inviterName: invitation.invitedBy.name ?? invitation.invitedBy.email,
        email: invitation.email,
        role: invitation.role,
        roleLabel: roleLabel(invitation.role),
        expiresAt: invitation.expiresAt.toISOString(),
        status: invitationStatus(invitation),
    }
}
