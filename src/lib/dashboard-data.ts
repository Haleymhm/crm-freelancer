import "server-only"
import { prisma } from "@/lib/prisma"
import { markOverdueInvoices } from "@/lib/invoices/status"
import { rangeWhere, type DateRange } from "@/lib/reports/range"

export async function getRecentInteractions(userId: string, limit = 5) {
    const interactions = await prisma.interaction.findMany({
        where: { userId },
        orderBy: { interactionDate: "desc" },
        take: limit,
        include: {
            client: { select: { id: true, name: true, type: true } },
            deal: { select: { id: true, title: true } },
        },
    })
    return interactions
}

export async function getPendingReminders(userId: string, limit = 5) {
    const reminders = await prisma.reminder.findMany({
        where: {
            userId,
            completed: false,
        },
        orderBy: { dueDate: "asc" },
        take: limit,
        include: {
            deal: { select: { id: true, title: true } },
        },
    })
    return reminders
}

export async function getDealsByStage(userId: string, range: DateRange = { from: null, to: null }) {
    const rangeFilter = rangeWhere(range)
    const deals = await prisma.deal.groupBy({
        by: ["stage"],
        where: { userId, ...(rangeFilter && { createdAt: rangeFilter }) },
        _count: { id: true },
        _sum: { value: true },
    })
    return deals
}

function buildMonths(range: DateRange) {
    const now = new Date()
    const start = range.from ?? new Date(now.getFullYear(), now.getMonth() - 5, 1)
    const end = range.to ?? now

    const months: { start: Date; end: Date; label: string }[] = []
    const cursor = new Date(start.getFullYear(), start.getMonth(), 1)
    const last = new Date(end.getFullYear(), end.getMonth(), 1)

    // Máximo 24 meses para no generar decenas de consultas
    while (cursor.getTime() <= last.getTime() && months.length < 24) {
        const monthStart = new Date(cursor.getFullYear(), cursor.getMonth(), 1)
        const monthEnd = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0, 23, 59, 59, 999)
        months.push({
            start: monthStart < start ? start : monthStart,
            end: monthEnd > end ? end : monthEnd,
            label: cursor.toLocaleDateString("es-MX", {
                month: "short",
                year: "2-digit",
            }),
        })
        cursor.setMonth(cursor.getMonth() + 1)
    }

    return months
}

export async function getMonthlyRevenue(
    userId: string,
    range: DateRange = { from: null, to: null }
) {
    const months = buildMonths(range)

    const revenue = await Promise.all(
        months.map(async (m) => {
            const result = await prisma.deal.aggregate({
                where: {
                    userId,
                    stage: "CERRADO_GANADO",
                    closedAt: {
                        gte: m.start,
                        lte: m.end,
                    },
                },
                _sum: { value: true },
            })
            return {
                month: m.label,
                revenue: Number(result._sum.value || 0),
            }
        })
    )

    return revenue
}

export async function getDealsConversion(
    userId: string,
    range: DateRange = { from: null, to: null }
) {
    const rangeFilter = rangeWhere(range)
    const deals = await prisma.deal.groupBy({
        by: ["stage"],
        where: {
            userId,
            ...(rangeFilter && { createdAt: rangeFilter }),
        },
        _count: { id: true },
    })

    const won = deals.find((d) => d.stage === "CERRADO_GANADO")?._count.id || 0
    const lost = deals.find((d) => d.stage === "CERRADO_PERDIDO")?._count.id || 0
    const active = deals
        .filter((d) => !["CERRADO_GANADO", "CERRADO_PERDIDO"].includes(d.stage))
        .reduce((sum, d) => sum + d._count.id, 0)

    const total = won + lost
    const conversionRate = total > 0 ? (won / total) * 100 : 0

    return {
        won,
        lost,
        active,
        conversionRate,
    }
}

export async function getReportSummary(
    userId: string,
    range: DateRange = { from: null, to: null }
) {
    await markOverdueInvoices(userId)

    const rangeFilter = rangeWhere(range)

    const [wonAggregate, invoicedAggregate, pendingAggregate, overdueCount] =
        await Promise.all([
            prisma.deal.aggregate({
                where: {
                    userId,
                    stage: "CERRADO_GANADO",
                    ...(rangeFilter && { closedAt: rangeFilter }),
                },
                _sum: { value: true },
                _count: { id: true },
            }),
            prisma.invoice.aggregate({
                where: {
                    userId,
                    status: { not: "CANCELADA" },
                    ...(rangeFilter && { createdAt: rangeFilter }),
                },
                _sum: { total: true },
                _count: { id: true },
            }),
            prisma.invoice.aggregate({
                where: {
                    userId,
                    status: { in: ["PENDIENTE", "VENCIDA"] },
                    ...(rangeFilter && { createdAt: rangeFilter }),
                },
                _sum: { total: true },
            }),
            prisma.invoice.count({
                where: {
                    userId,
                    status: "VENCIDA",
                    ...(rangeFilter && { createdAt: rangeFilter }),
                },
            }),
        ])

    return {
        wonValue: Number(wonAggregate._sum.value || 0),
        wonCount: wonAggregate._count.id,
        invoicedTotal: Number(invoicedAggregate._sum.total || 0),
        invoicedCount: invoicedAggregate._count.id,
        pendingTotal: Number(pendingAggregate._sum.total || 0),
        overdueCount,
    }
}
