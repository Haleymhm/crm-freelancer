import type { Prisma } from "@prisma/client"

/**
 * Construye el filtro del listado de usuarios del backoffice.
 * Busca por email, nombre o RUT de alguno de sus clientes.
 */
export function buildAdminUserWhere(search?: string | null): Prisma.UserWhereInput {
    const trimmed = search?.trim()
    if (!trimmed) return {}

    const mode = "insensitive" as const
    return {
        OR: [
            { email: { contains: trimmed, mode } },
            { name: { contains: trimmed, mode } },
            { clients: { some: { taxId: { contains: trimmed, mode } } } },
        ],
    }
}
