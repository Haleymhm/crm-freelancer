import "server-only"
import type { DealStage, Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import type { DealDTO, DealDetailDTO, PaginatedResult } from "@/types/crm"
import { buildPaginatedResult, normalizeCursor, normalizeLimit } from "./pagination"
import {
    serializeDeal,
    serializeInteraction,
    serializeInvoice,
    serializeQuote,
    serializeReminder,
} from "./serializers"
import { markOverdueInvoices } from "@/lib/invoices/status"
import type { TenantScope } from "@/lib/workspaces/scope"
import { tenantFilter } from "@/lib/workspaces/scope"

export interface ListDealsParams {
    scope: TenantScope
    search?: string | null
    stage?: DealStage | null
    cursor?: string | null
    limit?: string | number | null
}

export async function listDeals({
    scope,
    search,
    stage,
    cursor,
    limit,
}: ListDealsParams): Promise<PaginatedResult<DealDTO>> {
    const take = normalizeLimit(limit, 50, 200)
    const validCursor = normalizeCursor(cursor)
    const trimmedSearch = search?.trim()

    const where: Prisma.DealWhereInput = {
        ...tenantFilter(scope),
        ...(stage && { stage }),
        ...(trimmedSearch && {
            OR: [
                { title: { contains: trimmedSearch, mode: "insensitive" } },
                { client: { name: { contains: trimmedSearch, mode: "insensitive" } } },
            ],
        }),
    }

    const [rows, total] = await Promise.all([
        prisma.deal.findMany({
            where,
            select: {
                id: true,
                title: true,
                description: true,
                value: true,
                stage: true,
                clientId: true,
                expectedCloseDate: true,
                closedAt: true,
                createdAt: true,
                updatedAt: true,
                client: { select: { id: true, name: true, type: true } },
                _count: {
                    select: {
                        quotes: true,
                        invoices: true,
                        interactions: true,
                        reminders: true,
                    },
                },
                // Solo la última cotización resumida (sin items) para mantener liviano el pipeline (R-09)
                quotes: {
                    select: {
                        id: true,
                        quoteNumber: true,
                        status: true,
                        total: true,
                        createdAt: true,
                    },
                    orderBy: { createdAt: "desc" },
                    take: 1,
                },
            },
            orderBy: [{ createdAt: "desc" }, { id: "desc" }],
            take: take + 1,
            ...(validCursor ? { cursor: { id: validCursor }, skip: 1 } : {}),
        }),
        prisma.deal.count({ where }),
    ])

    return buildPaginatedResult(rows, take, total, serializeDeal)
}

export async function listDealOptions(
    scope: TenantScope
): Promise<{ id: string; title: string }[]> {
    return prisma.deal.findMany({
        where: tenantFilter(scope),
        select: { id: true, title: true },
        orderBy: { createdAt: "desc" },
        take: 200,
    })
}

export async function getDealDetail(
    scope: TenantScope,
    dealId: string
): Promise<DealDetailDTO | null> {
    await markOverdueInvoices(scope)

    const deal = await prisma.deal.findFirst({
        where: { id: dealId, ...tenantFilter(scope) },
        select: {
            id: true,
            title: true,
            description: true,
            value: true,
            stage: true,
            clientId: true,
            expectedCloseDate: true,
            closedAt: true,
            createdAt: true,
            updatedAt: true,
            client: { select: { id: true, name: true, type: true } },
            quotes: {
                select: {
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
                },
                orderBy: { createdAt: "desc" },
            },
            invoices: {
                select: {
                    id: true,
                    dealId: true,
                    quoteId: true,
                    invoiceNumber: true,
                    status: true,
                    items: true,
                    subtotal: true,
                    tax: true,
                    taxRate: true,
                    total: true,
                    dueDate: true,
                    paidAt: true,
                    sentAt: true,
                    notes: true,
                    createdAt: true,
                    updatedAt: true,
                    deal: {
                        select: {
                            id: true,
                            title: true,
                            client: { select: { id: true, name: true, type: true } },
                        },
                    },
                },
                orderBy: { createdAt: "desc" },
            },
            interactions: {
                select: {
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
                },
                orderBy: { interactionDate: "desc" },
            },
            reminders: {
                select: {
                    id: true,
                    dealId: true,
                    message: true,
                    dueDate: true,
                    completed: true,
                    completedAt: true,
                    createdAt: true,
                    updatedAt: true,
                    deal: { select: { id: true, title: true } },
                },
                orderBy: [{ completed: "asc" }, { dueDate: "asc" }],
            },
        },
    })

    if (!deal) return null

    return {
        id: deal.id,
        title: deal.title,
        description: deal.description,
        value: Number(deal.value),
        stage: deal.stage,
        clientId: deal.clientId,
        expectedCloseDate: deal.expectedCloseDate
            ? deal.expectedCloseDate.toISOString()
            : null,
        closedAt: deal.closedAt ? deal.closedAt.toISOString() : null,
        createdAt: deal.createdAt.toISOString(),
        updatedAt: deal.updatedAt.toISOString(),
        client: deal.client,
        quotes: deal.quotes.map(serializeQuote),
        invoices: deal.invoices.map(serializeInvoice),
        interactions: deal.interactions.map(serializeInteraction),
        reminders: deal.reminders.map(serializeReminder),
    }
}
