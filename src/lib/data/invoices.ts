import "server-only"
import type { InvoiceStatus, Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import type { InvoiceDTO, PaginatedResult } from "@/types/crm"
import { buildPaginatedResult, normalizeCursor, normalizeLimit } from "./pagination"
import { serializeInvoice } from "./serializers"
import { markOverdueInvoices } from "@/lib/invoices/status"
import type { TenantScope } from "@/lib/workspaces/scope"
import { tenantFilter } from "@/lib/workspaces/scope"

export const invoiceSelect = {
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
} satisfies Prisma.InvoiceSelect

export interface ListInvoicesParams {
    scope: TenantScope
    dealId?: string | null
    status?: InvoiceStatus | null
    search?: string | null
    cursor?: string | null
    limit?: string | number | null
}

export async function listInvoices({
    scope,
    dealId,
    status,
    search,
    cursor,
    limit,
}: ListInvoicesParams): Promise<PaginatedResult<InvoiceDTO>> {
    await markOverdueInvoices(scope)

    const take = normalizeLimit(limit, 20, 100)
    const validCursor = normalizeCursor(cursor)
    const trimmedSearch = search?.trim()

    const where: Prisma.InvoiceWhereInput = {
        ...tenantFilter(scope),
        ...(dealId && { dealId }),
        ...(status && { status }),
        ...(trimmedSearch && {
            OR: [
                { invoiceNumber: { contains: trimmedSearch, mode: "insensitive" } },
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
        prisma.invoice.findMany({
            where,
            select: invoiceSelect,
            orderBy: [{ createdAt: "desc" }, { id: "desc" }],
            take: take + 1,
            ...(validCursor ? { cursor: { id: validCursor }, skip: 1 } : {}),
        }),
        prisma.invoice.count({ where }),
    ])

    return buildPaginatedResult(rows, take, total, serializeInvoice)
}
