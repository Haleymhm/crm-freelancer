import type { WorkspaceRole } from "@/lib/workspaces/permissions"
import type { InvitationStatus } from "@/lib/workspaces/invitation-rules"

export interface TeamMemberDTO {
    membershipId: string
    userId: string
    name: string | null
    email: string
    role: WorkspaceRole
    joinedAt: string
    isSelf: boolean
    canChangeRole: boolean
    canRemove: boolean
    canTransferOwnership: boolean
}

export interface TeamInvitationDTO {
    id: string
    email: string
    role: WorkspaceRole
    status: InvitationStatus
    createdAt: string
    expiresAt: string
    canManage: boolean
}

export interface WorkspaceAuditDTO {
    id: string
    action: string
    actorEmail: string
    targetEmail: string | null
    metadata: Record<string, unknown> | null
    createdAt: string
}
