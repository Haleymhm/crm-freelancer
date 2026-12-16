import "server-only"
import type { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { nextProductCode } from "@/lib/products/codes"
import type { PaginatedResult, ProductDTO } from "@/types/crm"
import { buildPaginatedResult, normalizeCursor, normalizeLimit } from "./pagination"
import { serializeProduct } from "./serializers"
import type { TenantScope } from "@/lib/workspaces/scope"
import { tenantFilter } from "@/lib/workspaces/scope"

export type ProductStatusFilter = "ALL" | "ACTIVE" | "ARCHIVED"

export const productSelect = {
    id: true,
    code: true,
    name: true,
    description: true,
    unitPrice: true,
    taxRate: true,
    active: true,
    createdAt: true,
    updatedAt: true,
} satisfies Prisma.ProductSelect

export interface ListProductsParams {
    scope: TenantScope
    search?: string | null
    status?: ProductStatusFilter | null
    cursor?: string | null
    limit?: string | number | null
}

export async function listProducts({
    scope,
    search,
    status = "ACTIVE",
    cursor,
    limit,
}: ListProductsParams): Promise<PaginatedResult<ProductDTO>> {
    const take = normalizeLimit(limit, 20, 100)
    const validCursor = normalizeCursor(cursor)
    const trimmedSearch = search?.trim()

    const where: Prisma.ProductWhereInput = {
        ...tenantFilter(scope),
        ...(status === "ACTIVE" && { active: true }),
        ...(status === "ARCHIVED" && { active: false }),
        ...(trimmedSearch && {
            OR: [
                { code: { contains: trimmedSearch, mode: "insensitive" } },
                { name: { contains: trimmedSearch, mode: "insensitive" } },
                { description: { contains: trimmedSearch, mode: "insensitive" } },
            ],
        }),
    }

    const [rows, total] = await Promise.all([
        prisma.product.findMany({
            where,
            select: productSelect,
            orderBy: [{ createdAt: "desc" }, { id: "desc" }],
            take: take + 1,
            ...(validCursor ? { cursor: { id: validCursor }, skip: 1 } : {}),
        }),
        prisma.product.count({ where }),
    ])

    return buildPaginatedResult(rows, take, total, serializeProduct)
}

/** Obtiene el siguiente código sugerido sin reservar todavía el valor. */
export async function getNextProductCode(scope: TenantScope): Promise<string> {
    // Los códigos son únicos por workspace, no por usuario: la sugerencia
    // siempre parte de los productos del workspace activo, aunque el flag de
    // lecturas esté apagado.
    const products = await prisma.product.findMany({
        where: { workspaceId: scope.workspaceId },
        select: { code: true },
    })

    return nextProductCode(products.map((product) => product.code))
}
