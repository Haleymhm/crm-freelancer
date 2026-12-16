import "server-only"
import type { ClientType, Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import type { ClientDTO, ClientDetailDTO, ClientOptionDTO, PaginatedResult } from "@/types/crm"
import type { TenantScope } from "@/lib/workspaces/scope"
import { tenantFilter } from "@/lib/workspaces/scope"
import { buildPaginatedResult, normalizeCursor, normalizeLimit } from "./pagination"
import {
    serializeClient,
    serializeInteraction,
    serializeInvoice,
    serializeQuote,
} from "./serializers"

export const clientSelect = {
    id: true,
    type: true,
    name: true,
    taxId: true,
    email: true,
    phone: true,
    contactName: true,
    website: true,
    address: true,
    notes: true,
    createdAt: true,
    updatedAt: true,
} satisfies Prisma.ClientSelect

export interface ListClientsParams {
    scope: TenantScope
    search?: string | null
    type?: ClientType | null
    cursor?: string | null
    limit?: string | number | null
}

export async function listClients({
    scope,
    search,
    type,
    cursor,
    limit,
}: ListClientsParams): Promise<PaginatedResult<ClientDTO>> {
    const take = normalizeLimit(limit, 20, 100)
    const validCursor = normalizeCursor(cursor)
    const trimmedSearch = search?.trim()

    const where: Prisma.ClientWhereInput = {
        ...tenantFilter(scope),
        ...(type && { type }),
        ...(trimmedSearch && {
            OR: [
                { name: { contains: trimmedSearch, mode: "insensitive" } },
                { taxId: { contains: trimmedSearch, mode: "insensitive" } },
                { email: { contains: trimmedSearch, mode: "insensitive" } },
                { phone: { contains: trimmedSearch, mode: "insensitive" } },
                { contactName: { contains: trimmedSearch, mode: "insensitive" } },
            ],
        }),
    }

    const [rows, total] = await Promise.all([
        prisma.client.findMany({
            where,
            select: clientSelect,
            orderBy: [{ createdAt: "desc" }, { id: "desc" }],
            take: take + 1,
            ...(validCursor ? { cursor: { id: validCursor }, skip: 1 } : {}),
        }),
        prisma.client.count({ where }),
    ])

    return buildPaginatedResult(rows, take, total, serializeClient)
}

export async function listClientOptions(scope: TenantScope): Promise<ClientOptionDTO[]> {
    return prisma.client.findMany({
        where: tenantFilter(scope),
        select: { id: true, name: true, type: true },
        orderBy: { name: "asc" },
        take: 200,
    })
}

export async function getClientDetail(
    scope: TenantScope,
    clientId: string
): Promise<ClientDetailDTO | null> {
    const client = await prisma.client.findFirst({
        where: { id: clientId, ...tenantFilter(scope) },
        select: clientSelect,
    })

    if (!client) return null

    const [deals, quotes, invoices, interactions] = await Promise.all([
        prisma.deal.findMany({
            where: { ...tenantFilter(scope), clientId: client.id },
            select: {
                id: true,
                title: true,
                value: true,
                stage: true,
                expectedCloseDate: true,
                createdAt: true,
                _count: { select: { quotes: true, invoices: true } },
            },
            orderBy: { createdAt: "desc" },
        }),
        prisma.quote.findMany({
            where: { ...tenantFilter(scope), deal: { clientId: client.id } },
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
        }),
        prisma.invoice.findMany({
            where: { ...tenantFilter(scope), deal: { clientId: client.id } },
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
        }),
        prisma.interaction.findMany({
            where: {
                ...tenantFilter(scope),
                OR: [{ clientId: client.id }, { deal: { clientId: client.id } }],
            },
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
        }),
    ])

    return {
        client: serializeClient(client),
        deals: deals.map((d) => ({
            id: d.id,
            title: d.title,
            value: Number(d.value),
            stage: d.stage,
            expectedCloseDate: d.expectedCloseDate ? d.expectedCloseDate.toISOString() : null,
            createdAt: d.createdAt.toISOString(),
            _count: d._count,
        })),
        quotes: quotes.map(serializeQuote),
        invoices: invoices.map(serializeInvoice),
        interactions: interactions.map(serializeInteraction),
    }
}