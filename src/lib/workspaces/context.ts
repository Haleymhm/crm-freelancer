import "server-only"
import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { ensurePersonalWorkspace } from "@/lib/workspaces/service"
import {
    currentTenantMode,
    pickActiveWorkspace,
    type TenantScope,
} from "@/lib/workspaces/scope"

/** Subconjunto de la sesión que necesita el contexto de tenant. */
export interface SessionLike {
    user?: {
        id?: string
        name?: string | null
        email?: string | null
        workspaceId?: string | null
    } | null
}

/**
 * Resuelve el workspace activo del usuario efectivo.
 *
 * Se consulta la base de datos aunque el JWT ya lleve un `workspaceId`: así una
 * membership revocada deja de dar acceso de inmediato y un token manipulado no
 * sirve para entrar en un workspace ajeno.
 */
async function resolveActiveWorkspaceId(
    userId: string,
    requested?: string | null
): Promise<string | null> {
    const memberships = await prisma.membership.findMany({
        where: { userId },
        select: { workspaceId: true, createdAt: true },
    })

    return pickActiveWorkspace(memberships, requested)
}

/**
 * Construye el alcance de datos de una sesión.
 *
 * Devuelve `null` solo cuando no hay usuario autenticado. Si el usuario no
 * pertenece a ningún workspace se le crea el personal (autocuración), de modo
 * que nunca queda bloqueado por un backfill incompleto.
 */
export async function resolveTenantScope(
    session: SessionLike | null
): Promise<TenantScope | null> {
    const userId = session?.user?.id
    if (!userId) return null

    let workspaceId = await resolveActiveWorkspaceId(userId, session?.user?.workspaceId)

    if (!workspaceId) {
        workspaceId = await ensurePersonalWorkspace({
            id: userId,
            name: session?.user?.name,
            email: session?.user?.email ?? "",
        })
    }

    return { userId, workspaceId, mode: currentTenantMode() }
}

/** Atajo para páginas y rutas: resuelve el alcance de la sesión actual. */
export async function getTenantScope(): Promise<TenantScope | null> {
    const session = await auth()
    return resolveTenantScope(session)
}