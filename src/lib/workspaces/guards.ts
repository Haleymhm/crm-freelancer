import "server-only"
import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { resolveTenantScope } from "./context"
import {
    can,
    type WorkspacePermission,
    type WorkspaceRole,
} from "./permissions"

/** Actor de una petición con su rol real dentro del workspace activo. */
export interface WorkspaceActor {
    userId: string
    workspaceId: string
    role: WorkspaceRole
    email: string
    name: string | null
    impersonating: boolean
}

/**
 * Resuelve el actor y su rol desde `memberships`, no desde el JWT. El alcance
 * ya valida que la membership exista; aquí solo se lee el rol vigente.
 */
export async function getWorkspaceActor(): Promise<WorkspaceActor | null> {
    const session = await auth()
    if (!session?.user?.id) return null

    const scope = await resolveTenantScope(session)
    if (!scope) return null

    const membership = await prisma.membership.findUnique({
        where: {
            workspaceId_userId: {
                workspaceId: scope.workspaceId,
                userId: scope.userId,
            },
        },
        select: { role: true },
    })

    if (!membership) return null

    return {
        userId: scope.userId,
        workspaceId: scope.workspaceId,
        role: membership.role,
        email: session.user.email ?? "",
        name: session.user.name ?? null,
        impersonating: Boolean(session.impersonation),
    }
}

/** Comprueba un permiso concreto sobre el workspace activo. */
export function actorCan(actor: WorkspaceActor, permission: WorkspacePermission): boolean {
    return can(actor.role, permission)
}
