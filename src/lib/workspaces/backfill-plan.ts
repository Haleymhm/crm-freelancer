/**
 * Plan de backfill de workspaces.
 *
 * La lógica vive separada de Prisma para poder probarla sin base de datos:
 * recibe el estado actual y devuelve qué habría que crear y qué filas habría
 * que asociar. El script de backfill se limita a aplicar el plan.
 */

export interface BackfillUser {
    id: string
    name?: string | null
    email: string
    /** Memberships que ya tiene el usuario. */
    memberships: { workspaceId: string }[]
}

export interface BackfillPlanEntry {
    userId: string
    name: string
    slug: string
    role: "OWNER"
}

export interface BackfillPlan {
    /** Workspaces que hay que crear para usuarios sin membership. */
    create: BackfillPlanEntry[]
    /** Filas de negocio que hay que asociar a un workspace. */
    attach: { userId: string; workspaceId: string }[]
    /** Usuarios que ya tienen workspace y se dejan intactos. */
    untouched: string[]
}

/**
 * Calcula el plan de backfill a partir del estado actual.
 *
 * - Un usuario sin membership recibe un workspace personal con rol OWNER.
 * - Un usuario con membership no se toca: es el caso idempotente.
 * - Las filas de negocio se asocian al workspace más antiguo del usuario, que
 *   es el personal en el caso normal.
 */
export function buildBackfillPlan(users: BackfillUser[]): BackfillPlan {
    const create: BackfillPlanEntry[] = []
    const attach: { userId: string; workspaceId: string }[] = []
    const untouched: string[] = []

    for (const user of users) {
        const oldestMembership = [...user.memberships].sort((a, b) =>
            a.workspaceId.localeCompare(b.workspaceId)
        )[0]

        if (!oldestMembership) {
            create.push({
                userId: user.id,
                name: "",
                slug: "",
                role: "OWNER",
            })
            continue
        }

        untouched.push(user.id)
        attach.push({ userId: user.id, workspaceId: oldestMembership.workspaceId })
    }

    return { create, attach, untouched }
}

/**
 * Cuenta las filas de negocio que quedaron sin workspace y por tabla.
 * Se usa en `pnpm workspace verify` para auditar el resultado del backfill.
 */
export function summarizeOrphans(
    counts: Record<string, number>
): { table: string; pending: number }[] {
    return Object.entries(counts)
        .filter(([, pending]) => pending > 0)
        .map(([table, pending]) => ({ table, pending }))
        .sort((a, b) => b.pending - a.pending)
}