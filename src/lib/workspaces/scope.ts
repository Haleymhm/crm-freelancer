/**
 * Alcance de datos (tenant) de una petición.
 *
 * El `userId` identifica al autor de cada registro; el `workspaceId`, al
 * espacio de trabajo al que pertenece. `mode` decide qué columna filtran las
 * lecturas:
 *
 * - `USER`: filtra por `userId`, el comportamiento anterior a los workspaces.
 * - `WORKSPACE`: filtra por `workspaceId`, el aislamiento multi-tenant real.
 *
 * La lógica vive aquí, sin Prisma ni Next.js, para poder probarla sin base de
 * datos y para que todas las consultas compartan el mismo criterio.
 */

export type TenantMode = "USER" | "WORKSPACE"

export interface TenantScope {
    /** Usuario autenticado: autor de los registros que crea. */
    userId: string
    /** Workspace activo de la sesión. */
    workspaceId: string
    /** Columna por la que se filtran las lecturas. */
    mode: TenantMode
}

/**
 * Modo de filtrado según el flag `WORKSPACES`.
 *
 * Apagado por defecto: el despliegue de la 7.2 no cambia el comportamiento
 * visible hasta que se active explícitamente.
 */
export function currentTenantMode(
    env: Record<string, string | undefined> = process.env
): TenantMode {
    return env.WORKSPACES === "true" ? "WORKSPACE" : "USER"
}

/** Filtro que aplica la capa de datos sobre cualquier tabla de negocio. */
export function tenantFilter(
    scope: TenantScope
): { userId: string } | { workspaceId: string } {
    return scope.mode === "WORKSPACE"
        ? { workspaceId: scope.workspaceId }
        : { userId: scope.userId }
}

/**
 * Indica si el usuario pertenece al workspace indicado.
 * Se usa para validar el cambio de workspace y para descartar tokens cuyo
 * workspace activo ya no es válido.
 */
export function isWorkspaceMember(
    memberships: { workspaceId: string }[],
    workspaceId: string | null | undefined
): boolean {
    if (!workspaceId) return false
    return memberships.some((membership) => membership.workspaceId === workspaceId)
}

/**
 * Elige el workspace activo: el solicitado si el usuario es miembro y, si no,
 * el más antiguo. Devuelve `null` cuando el usuario no tiene ninguno.
 */
export function pickActiveWorkspace(
    memberships: { workspaceId: string; createdAt: Date | string }[],
    requested?: string | null
): string | null {
    const ordered = [...memberships].sort((a, b) => {
        const aTime = new Date(a.createdAt).getTime()
        const bTime = new Date(b.createdAt).getTime()
        if (aTime !== bTime) return aTime - bTime
        return a.workspaceId.localeCompare(b.workspaceId)
    })

    if (requested && ordered.some((membership) => membership.workspaceId === requested)) {
        return requested
    }

    return ordered[0]?.workspaceId ?? null
}