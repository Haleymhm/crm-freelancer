import "server-only"
import type { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { nextProductCode } from "@/lib/products/codes"
import type { PaginatedResult, ProductDTO } from "@/types/crm"
import { buildPaginatedResult, normalizeCursor, normalizeLimit } from "./pagination"
import { serializeProduct } from "./serializers"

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
    userId: string
    search?: string | null
    status?: ProductStatusFilter | null
    cursor?: string | null
    limit?: string | number | null
}

export async function listProducts({
    userId,
    search,
    status = "ACTIVE",
    cursor,
    limit,
}: ListProductsParams): Promise<PaginatedResult<ProductDTO>> {
    const take = normalizeLimit(limit, 20, 100)
    const validCursor = normalizeCursor(cursor)
    const trimmedSearch = search?.trim()

    const where: Prisma.ProductWhereInput = {
        userId,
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
export async function getNextProductCode(userId: string): Promise<string> {
    const products = await prisma.product.findMany({
        where: { userId },
        select: { code: true },
    })

    return nextProductCode(products.map((product) => product.code))
}
