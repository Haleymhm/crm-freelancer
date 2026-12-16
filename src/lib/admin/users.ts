import "server-only"
import type { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import type { PaginatedResult } from "@/types/crm"
import type {
    AdminAuditEntryDTO,
    AdminOverviewDTO,
    AdminUserDTO,
    AdminUserNoteDTO,
} from "@/types/admin"
import { buildPaginatedResult, normalizeCursor, normalizeLimit } from "@/lib/data/pagination"
import { buildAdminUserWhere } from "@/lib/admin/search"

export const adminUserSelect = {
    id: true,
    email: true,
    name: true,
    role: true,
    emailVerified: true,
    lastLoginAt: true,
    suspendedAt: true,
    suspensionReason: true,
    createdAt: true,
    _count: {
        select: {
            clients: true,
            deals: true,
            quotes: true,
            invoices: true,
            products: true,
        },
    },
} satisfies Prisma.UserSelect

type AdminUserRow = Prisma.UserGetPayload<{ select: typeof adminUserSelect }>

function serializeAdminUser(row: AdminUserRow): AdminUserDTO {
    return {
        id: row.id,
        email: row.email,
        name: row.name,
        role: row.role,
        emailVerified: Boolean(row.emailVerified),
        lastLoginAt: row.lastLoginAt ? row.lastLoginAt.toISOString() : null,
        suspendedAt: row.suspendedAt ? row.suspendedAt.toISOString() : null,
        suspensionReason: row.suspensionReason,
        createdAt: row.createdAt.toISOString(),
        counts: {
            clients: row._count.clients,
            deals: row._count.deals,
            quotes: row._count.quotes,
            invoices: row._count.invoices,
            products: row._count.products,
        },
    }
}

interface ListAdminUsersParams {
    search?: string | null
    cursor?: string | null
    limit?: string | number | null
}

export async function listAdminUsers({
    search,
    cursor,
    limit,
}: ListAdminUsersParams): Promise<PaginatedResult<AdminUserDTO>> {
    const take = normalizeLimit(limit, 20, 50)
    const validCursor = normalizeCursor(cursor)
    const where = buildAdminUserWhere(search)

    const [rows, total] = await Promise.all([
        prisma.user.findMany({
            where,
            select: adminUserSelect,
            orderBy: [{ createdAt: "desc" }, { id: "desc" }],
            take: take + 1,
            ...(validCursor ? { cursor: { id: validCursor }, skip: 1 } : {}),
        }),
        prisma.user.count({ where }),
    ])

    return buildPaginatedResult(rows, take, total, serializeAdminUser)
}

export async function getAdminUserDetail(id: string): Promise<AdminUserDTO | null> {
    if (!id) return null
    const user = await prisma.user.findUnique({
        where: { id },
        select: adminUserSelect,
    })
    return user ? serializeAdminUser(user) : null
}

export async function getAdminOverview(): Promise<AdminOverviewDTO> {
    const now = new Date()
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000)
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1)

    const [
        totalUsers,
        verifiedUsers,
        activeUsersLast7Days,
        staffUsers,
        newUsersThisMonth,
        totalQuotes,
        totalInvoices,
    ] = await Promise.all([
        prisma.user.count(),
        prisma.user.count({ where: { emailVerified: { not: null } } }),
        prisma.user.count({ where: { lastLoginAt: { gte: sevenDaysAgo } } }),
        prisma.user.count({ where: { role: "STAFF" } }),
        prisma.user.count({ where: { createdAt: { gte: monthStart } } }),
        prisma.quote.count(),
        prisma.invoice.count(),
    ])

    return {
        totalUsers,
        verifiedUsers,
        activeUsersLast7Days,
        staffUsers,
        newUsersThisMonth,
        totalQuotes,
        totalInvoices,
    }
}

export async function listUserNotes(userId: string): Promise<AdminUserNoteDTO[]> {
    const rows = await prisma.adminUserNote.findMany({
        where: { userId },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 50,
    })

    return rows.map((row) => ({
        id: row.id,
        body: row.body,
        authorEmail: row.authorEmail,
        createdAt: row.createdAt.toISOString(),
    }))
}

export async function listUserAudit(
    userId: string,
    limit = 20
): Promise<AdminAuditEntryDTO[]> {
    const take = normalizeLimit(limit, 20, 50)
    const rows = await prisma.adminAuditLog.findMany({
        where: { targetUserId: userId },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take,
    })

    return rows.map((row) => ({
        id: row.id,
        action: row.action,
        actorEmail: row.actorEmail,
        targetEmail: row.targetEmail,
        ip: row.ip,
        createdAt: row.createdAt.toISOString(),
    }))
}
