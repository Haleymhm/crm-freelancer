import "server-only"
import type { InteractionType, Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import type { InteractionDTO, PaginatedResult } from "@/types/crm"
import { buildPaginatedResult, normalizeCursor, normalizeLimit } from "./pagination"
import { serializeInteraction } from "./serializers"
import type { TenantScope } from "@/lib/workspaces/scope"
import { tenantFilter } from "@/lib/workspaces/scope"

export const interactionSelect = {
    id: true,
    type: true,
    subject: true,
    notes: true,
    clientId: true,
    dealId: true,
    interactionDate: true,
    createdAt: true,
    client: { select: { id: true, name: true, type: true } },
    deal: { select: { id: true, title: true } },
} satisfies Prisma.InteractionSelect

export interface ListInteractionsParams {
    scope: TenantScope
    clientId?: string | null
    dealId?: string | null
    type?: InteractionType | null
    search?: string | null
    cursor?: string | null
    limit?: string | number | null
}

export async function listInteractions({
    scope,
    clientId,
    dealId,
    type,
    search,
    cursor,
    limit,
}: ListInteractionsParams): Promise<PaginatedResult<InteractionDTO>> {
    const take = normalizeLimit(limit, 20, 100)
    const validCursor = normalizeCursor(cursor)
    const trimmedSearch = search?.trim()

    const where: Prisma.InteractionWhereInput = {
        ...tenantFilter(scope),
        ...(clientId && { clientId }),
        ...(dealId && { dealId }),
        ...(type && { type }),
        ...(trimmedSearch && {
            OR: [
                { subject: { contains: trimmedSearch, mode: "insensitive" } },
                { notes: { contains: trimmedSearch, mode: "insensitive" } },
            ],
        }),
    }

    const [rows, total] = await Promise.all([
        prisma.interaction.findMany({
            where,
            select: interactionSelect,
            orderBy: [{ interactionDate: "desc" }, { id: "desc" }],
            take: take + 1,
            ...(validCursor ? { cursor: { id: validCursor }, skip: 1 } : {}),
        }),
        prisma.interaction.count({ where }),
    ])

    return buildPaginatedResult(rows, take, total, serializeInteraction)
}
