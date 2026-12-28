import "server-only"
import type { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import {
    RESOURCE_META,
    USAGE_RESOURCES,
    evaluateResourceLimit,
    periodBounds,
    type LimitEvaluation,
    type UsageResource,
} from "@/lib/billing/entitlements"
import { resolveWorkspaceSubscription } from "@/lib/billing/subscription"
import { QUOTA_EMAIL_KINDS } from "@/lib/email/kinds"
import {
    calculatePlanMonthlyPrice,
    getPlanDefinition,
} from "@/lib/billing/plans"
import type { BillingOverviewDTO, BillingUsageItemDTO } from "@/types/billing"

export type UsageEventKind = "EXPORT"

/**
 * Cuenta el consumo de un recurso para el workspace. Las cuotas mensuales usan
 * el mes calendario UTC; las totales incluyen archivados para que archivar no
 * libere cupo. Todo se cuenta por workspace aunque WORKSPACES esté apagado.
 */
export async function getUsageCount(
    workspaceId: string,
    resource: UsageResource,
    now: Date = new Date()
): Promise<number> {
    const period = periodBounds(now)
    const monthWindow = { gte: period.start, lt: period.end }

    switch (resource) {
        case "clients":
            return prisma.client.count({ where: { workspaceId } })
        case "quotes":
            return prisma.quote.count({
                where: { workspaceId, createdAt: monthWindow },
            })
        case "invoices":
            return prisma.invoice.count({
                where: { workspaceId, createdAt: monthWindow },
            })
        case "products":
            return prisma.product.count({ where: { workspaceId } })
        case "emails":
            return prisma.emailSend.count({
                where: {
                    workspaceId,
                    kind: { in: [...QUOTA_EMAIL_KINDS] },
                    createdAt: monthWindow,
                },
            })
        case "exports":
            return prisma.usageEvent.count({
                where: {
                    workspaceId,
                    kind: "EXPORT",
                    createdAt: monthWindow,
                },
            })
        case "members":
            return prisma.membership.count({ where: { workspaceId } })
    }
}

export async function getAllUsageCounts(
    workspaceId: string,
    now: Date = new Date()
): Promise<Record<UsageResource, number>> {
    const counts = await Promise.all(
        USAGE_RESOURCES.map((resource) =>
            getUsageCount(workspaceId, resource, now)
        )
    )
    return Object.fromEntries(
        USAGE_RESOURCES.map((resource, index) => [resource, counts[index]])
    ) as Record<UsageResource, number>
}

/** Evalúa si el workspace puede consumir una unidad más del recurso. */
export async function checkResourceLimit(
    workspaceId: string,
    resource: UsageResource,
    now: Date = new Date()
): Promise<LimitEvaluation> {
    const [resolved, used] = await Promise.all([
        resolveWorkspaceSubscription(workspaceId, now),
        getUsageCount(workspaceId, resource, now),
    ])
    return evaluateResourceLimit(resolved.effectivePlan, resource, used)
}

export async function recordUsageEvent(input: {
    workspaceId: string
    userId?: string | null
    kind: UsageEventKind
    metadata?: Prisma.InputJsonValue
}): Promise<void> {
    await prisma.usageEvent.create({
        data: {
            workspaceId: input.workspaceId,
            userId: input.userId ?? null,
            kind: input.kind,
            metadata: input.metadata,
        },
    })
}

export async function getBillingOverview(
    workspaceId: string,
    now: Date = new Date()
): Promise<BillingOverviewDTO | null> {
    const [workspace, resolved, counts] = await Promise.all([
        prisma.workspace.findUnique({
            where: { id: workspaceId },
            select: { id: true, name: true },
        }),
        resolveWorkspaceSubscription(workspaceId, now),
        getAllUsageCounts(workspaceId, now),
    ])

    if (!workspace) return null

    const period = periodBounds(now)
    const usage: BillingUsageItemDTO[] = USAGE_RESOURCES.map((resource) => {
        const meta = RESOURCE_META[resource]
        const evaluation = evaluateResourceLimit(
            resolved.effectivePlan,
            resource,
            counts[resource]
        )
        return {
            resource,
            label: meta.label,
            period: meta.period,
            used: evaluation.used,
            limit: evaluation.limit,
            remaining: evaluation.remaining,
            percent: evaluation.percent,
            level: evaluation.level,
        }
    })

    const planDefinition = getPlanDefinition(resolved.effectivePlan)
    const seats = Math.max(1, counts.members)

    return {
        workspaceId: workspace.id,
        workspaceName: workspace.name,
        effectivePlan: resolved.effectivePlan,
        subscribedPlan: resolved.subscription.plan,
        status: resolved.subscription.status,
        trialEndsAt: resolved.subscription.trialEndsAt
            ? resolved.subscription.trialEndsAt.toISOString()
            : null,
        trialDaysLeft: resolved.trialDaysLeft,
        grandfathered: resolved.subscription.grandfathered,
        seats,
        billingUnit: planDefinition.billingUnit,
        monthlyPriceClp: calculatePlanMonthlyPrice(
            resolved.effectivePlan,
            seats
        ),
        periodStart: period.start.toISOString(),
        periodEnd: period.end.toISOString(),
        usage,
    }
}
