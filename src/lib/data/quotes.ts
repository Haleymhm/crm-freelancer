import "server-only"
import type { Prisma, QuoteStatus } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import type { PaginatedResult, QuoteDTO } from "@/types/crm"
import { buildPaginatedResult, normalizeCursor, normalizeLimit } from "./pagination"
import { serializeQuote } from "./serializers"
import type { TenantScope } from "@/lib/workspaces/scope"
import { tenantFilter } from "@/lib/workspaces/scope"

export const quoteSelect = {
    id: true,
    dealId: true,
    quoteNumber: true,
    status: true,
    items: true,
    subtotal: true,
    tax: true,
    taxRate: true,
    total: true,
    validUntil: true,
    notes: true,
    sentAt: true,
    createdAt: true,
    updatedAt: true,
    deal: {
        select: {
            id: true,
            title: true,
            client: { select: { id: true, name: true, type: true } },
        },
    },
} satisfies Prisma.QuoteSelect

export interface ListQuotesParams {
    scope: TenantScope
    dealId?: string | null
    status?: QuoteStatus | null
    search?: string | null
    cursor?: string | null
    limit?: string | number | null
}

export async function listQuotes({
    scope,
    dealId,
    status,
    search,
    cursor,
    limit,
}: ListQuotesParams): Promise<PaginatedResult<QuoteDTO>> {
    const take = normalizeLimit(limit, 20, 100)
    const validCursor = normalizeCursor(cursor)
    const trimmedSearch = search?.trim()

    const where: Prisma.QuoteWhereInput = {
        ...tenantFilter(scope),
        ...(dealId && { dealId }),
        ...(status && { status }),
        ...(trimmedSearch && {
            OR: [
                { quoteNumber: { contains: trimmedSearch, mode: "insensitive" } },
                { deal: { title: { contains: trimmedSearch, mode: "insensitive" } } },
                {
                    deal: {
                        client: { name: { contains: trimmedSearch, mode: "insensitive" } },
                    },
                },
            ],
        }),
    }

    const [rows, total] = await Promise.all([
        prisma.quote.findMany({
            where,
            select: quoteSelect,
            orderBy: [{ createdAt: "desc" }, { id: "desc" }],
            take: take + 1,
            ...(validCursor ? { cursor: { id: validCursor }, skip: 1 } : {}),
        }),
        prisma.quote.count({ where }),
    ])

    return buildPaginatedResult(rows, take, total, serializeQuote)
}
