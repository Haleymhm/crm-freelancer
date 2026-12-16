import "server-only"
import { prisma } from "@/lib/prisma"
import { ensurePersonalWorkspace } from "@/lib/workspaces/service"
import {
    initialSubscriptionData,
    manualSubscriptionData,
    resolveEffectivePlan,
    trialDaysLeft,
} from "./entitlements"
import type { Plan, SubscriptionStatus } from "./plans"
import type { AdminUserPlanDTO } from "@/types/billing"

export interface ResolvedWorkspaceSubscription {
    subscription: {
        id: string
        workspaceId: string
        plan: Plan
        status: SubscriptionStatus
        trialEndsAt: Date | null
        currentPeriodStart: Date
        currentPeriodEnd: Date
        canceledAt: Date | null
        grandfathered: boolean
    }
    effectivePlan: Plan
    trialDaysLeft: number
}

/**
 * Devuelve la suscripción del workspace creando un trial de 14 días si aún no
 * existe. La migración de la Fase 3 backfillea los workspaces existentes como
 * PRO grandfathered; este camino cubre workspaces creados fuera de la app.
 */
export async function ensureWorkspaceSubscription(
    workspaceId: string,
    now: Date = new Date()
): Promise<ResolvedWorkspaceSubscription["subscription"]> {
    const subscription = await prisma.subscription.upsert({
        where: { workspaceId },
        update: {},
        create: {
            workspaceId,
            ...initialSubscriptionData(now),
        },
        select: {
            id: true,
            workspaceId: true,
            plan: true,
            status: true,
            trialEndsAt: true,
            currentPeriodStart: true,
            currentPeriodEnd: true,
            canceledAt: true,
            grandfathered: true,
        },
    })
    return subscription
}

/** Resuelve la suscripción contractual y el plan efectivo que rige cuotas. */
export async function resolveWorkspaceSubscription(
    workspaceId: string,
    now: Date = new Date()
): Promise<ResolvedWorkspaceSubscription> {
    const subscription = await ensureWorkspaceSubscription(workspaceId, now)
    return {
        subscription,
        effectivePlan: resolveEffectivePlan(subscription, now),
        trialDaysLeft: trialDaysLeft(subscription, now),
    }
}

/** Asignación manual desde staff/CLI: deja el plan activo y limpia el trial. */
export async function assignWorkspacePlan(
    workspaceId: string,
    plan: Plan,
    now: Date = new Date()
) {
    const data = manualSubscriptionData(plan, now)
    return prisma.subscription.upsert({
        where: { workspaceId },
        update: data,
        create: { workspaceId, ...data },
        select: {
            id: true,
            workspaceId: true,
            plan: true,
            status: true,
            trialEndsAt: true,
            grandfathered: true,
        },
    })
}

export async function getPrimaryWorkspaceForUser(userId: string) {
    const membership = await prisma.membership.findFirst({
        where: { userId },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        select: {
            workspace: {
                select: { id: true, name: true },
            },
        },
    })
    return membership?.workspace ?? null
}

export async function ensurePrimaryWorkspaceForUser(user: {
    id: string
    name?: string | null
    email: string
}) {
    const existing = await getPrimaryWorkspaceForUser(user.id)
    if (existing) return existing
    const workspaceId = await ensurePersonalWorkspace(user)
    return prisma.workspace.findUniqueOrThrow({
        where: { id: workspaceId },
        select: { id: true, name: true },
    })
}

export async function getAdminUserPlan(
    userId: string,
    now: Date = new Date()
): Promise<AdminUserPlanDTO | null> {
    const workspace = await getPrimaryWorkspaceForUser(userId)
    if (!workspace) return null

    const resolved = await resolveWorkspaceSubscription(workspace.id, now)
    return {
        workspaceId: workspace.id,
        workspaceName: workspace.name,
        plan: resolved.effectivePlan,
        subscribedPlan: resolved.subscription.plan,
        status: resolved.subscription.status,
        trialEndsAt: resolved.subscription.trialEndsAt
            ? resolved.subscription.trialEndsAt.toISOString()
            : null,
        grandfathered: resolved.subscription.grandfathered,
    }
}
