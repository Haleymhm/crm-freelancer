import "server-only"
import type { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import type { PaginatedResult, ReminderDTO } from "@/types/crm"
import { buildPaginatedResult, normalizeCursor, normalizeLimit } from "./pagination"
import { serializeReminder } from "./serializers"
import type { TenantScope } from "@/lib/workspaces/scope"
import { tenantFilter } from "@/lib/workspaces/scope"

export const reminderSelect = {
    id: true,
    dealId: true,
    message: true,
    dueDate: true,
    completed: true,
    completedAt: true,
    createdAt: true,
    updatedAt: true,
    deal: { select: { id: true, title: true } },
} satisfies Prisma.ReminderSelect

export interface ListRemindersParams {
    scope: TenantScope
    dealId?: string | null
    completed?: boolean | null
    cursor?: string | null
    limit?: string | number | null
}

export async function listReminders({
    scope,
    dealId,
    completed,
    cursor,
    limit,
}: ListRemindersParams): Promise<PaginatedResult<ReminderDTO>> {
    const take = normalizeLimit(limit, 20, 100)
    const validCursor = normalizeCursor(cursor)

    const where: Prisma.ReminderWhereInput = {
        ...tenantFilter(scope),
        ...(dealId && { dealId }),
        ...(completed !== null && completed !== undefined && { completed }),
    }

    const [rows, total] = await Promise.all([
        prisma.reminder.findMany({
            where,
            select: reminderSelect,
            orderBy: [{ dueDate: "asc" }, { id: "asc" }],
            take: take + 1,
            ...(validCursor ? { cursor: { id: validCursor }, skip: 1 } : {}),
        }),
        prisma.reminder.count({ where }),
    ])

    return buildPaginatedResult(rows, take, total, serializeReminder)
}
