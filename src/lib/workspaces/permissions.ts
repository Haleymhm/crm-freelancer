/**
 * Matriz de permisos de un workspace.
 *
 * Vive fuera de Prisma y de Next.js para poder probarla de forma aislada y
 * para que la UI y los guards de servidor compartan exactamente las mismas
 * reglas. El rol que manda siempre es el de `memberships`: el JWT solo se usa
 * para pintar la interfaz.
 */

export type WorkspaceRole = "OWNER" | "ADMIN" | "MEMBER"

export const WORKSPACE_ROLES: readonly WorkspaceRole[] = ["OWNER", "ADMIN", "MEMBER"]

export function isWorkspaceRole(value: unknown): value is WorkspaceRole {
    return value === "OWNER" || value === "ADMIN" || value === "MEMBER"
}

export const WORKSPACE_PERMISSIONS = [
    "workspace.view",
    "workspace.update",
    "emailConfig.manage",
    "team.view",
    "team.invite",
    "team.manageRoles",
    "team.removeMembers",
    "team.transferOwnership",
    "crm.read",
    "crm.write",
] as const

export type WorkspacePermission = (typeof WORKSPACE_PERMISSIONS)[number]

const MEMBER_PERMISSIONS: readonly WorkspacePermission[] = [
    "workspace.view",
    "team.view",
    "crm.read",
    "crm.write",
]

const ADMIN_PERMISSIONS: readonly WorkspacePermission[] = [
    ...MEMBER_PERMISSIONS,
    "workspace.update",
    "emailConfig.manage",
    "team.invite",
    "team.manageRoles",
    "team.removeMembers",
]

const OWNER_PERMISSIONS: readonly WorkspacePermission[] = [
    ...ADMIN_PERMISSIONS,
    "team.transferOwnership",
]

const ROLE_PERMISSIONS: Record<WorkspaceRole, readonly WorkspacePermission[]> = {
    OWNER: OWNER_PERMISSIONS,
    ADMIN: ADMIN_PERMISSIONS,
    MEMBER: MEMBER_PERMISSIONS,
}

export function can(role: WorkspaceRole, permission: WorkspacePermission): boolean {
    return ROLE_PERMISSIONS[role].includes(permission)
}

export const ROLE_LABELS: Record<WorkspaceRole, string> = {
    OWNER: "Propietario",
    ADMIN: "Administrador",
    MEMBER: "Miembro",
}

export function roleLabel(role: WorkspaceRole): string {
    return ROLE_LABELS[role]
}

/** Roles que se pueden asignar desde una invitación o un cambio de rol. */
export type AssignableRole = Exclude<WorkspaceRole, "OWNER">

/** ¿Puede el actor invitar con ese rol? La propiedad solo se transfiere. */
export function canInviteRole(actorRole: WorkspaceRole, targetRole: WorkspaceRole): boolean {
    if (targetRole === "OWNER") return false
    if (actorRole === "OWNER") return true
    if (actorRole === "ADMIN") return targetRole === "MEMBER"
    return false
}

export interface ChangeRoleInput {
    actorRole: WorkspaceRole
    actorUserId: string
    targetUserId: string
    currentRole: WorkspaceRole
    nextRole: WorkspaceRole
}

/**
 * Cambio de rol dentro del equipo. Nadie puede cambiarse el rol a sí mismo
 * (la propiedad se transfiere aparte) ni tocar al propietario. Un ADMIN solo
 * gestiona a los MEMBER; no degrada ni asciende a otros ADMIN.
 */
export function canChangeMemberRole({
    actorRole,
    actorUserId,
    targetUserId,
    currentRole,
    nextRole,
}: ChangeRoleInput): boolean {
    if (actorUserId === targetUserId) return false
    if (currentRole === "OWNER" || nextRole === "OWNER") return false
    if (actorRole === "OWNER") return true
    if (actorRole === "ADMIN") return currentRole === "MEMBER"
    return false
}

export interface RemoveMemberInput {
    actorRole: WorkspaceRole
    actorUserId: string
    targetUserId: string
    targetRole: WorkspaceRole
}

/**
 * Expulsión de un miembro. Nunca se expulsa al propietario ni a uno mismo:
 * para salir del workspace o ceder la propiedad hay flujos explícitos.
 */
export function canRemoveMember({
    actorRole,
    actorUserId,
    targetUserId,
    targetRole,
}: RemoveMemberInput): boolean {
    if (actorUserId === targetUserId) return false
    if (targetRole === "OWNER") return false
    if (actorRole === "OWNER") return true
    if (actorRole === "ADMIN") return targetRole === "MEMBER"
    return false
}

export interface TransferOwnershipInput {
    actorRole: WorkspaceRole
    actorUserId: string
    targetUserId: string
    targetRole: WorkspaceRole
    ownerCount: number
}

/**
 * Transferencia de propiedad: solo el OWNER actual, a otro miembro y con al
 * menos un propietario en el workspace. La transacción deja al actor como
 * ADMIN, de modo que el número de propietarios no cambia.
 */
export function canTransferOwnership({
    actorRole,
    actorUserId,
    targetUserId,
    targetRole,
    ownerCount,
}: TransferOwnershipInput): boolean {
    if (actorRole !== "OWNER") return false
    if (actorUserId === targetUserId) return false
    if (targetRole === "OWNER") return false
    return ownerCount >= 1
}

export function countOwners(members: { role: WorkspaceRole }[]): number {
    return members.filter((member) => member.role === "OWNER").length
}

/** ¿El miembro indicado es el único propietario del workspace? */
export function isLastOwner(
    members: { userId: string; role: WorkspaceRole }[],
    userId: string
): boolean {
    const owners = members.filter((member) => member.role === "OWNER")
    return owners.length === 1 && owners[0]?.userId === userId
}
