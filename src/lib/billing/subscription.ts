import "server-only"
import { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { ensurePersonalWorkspace } from "@/lib/workspaces/service"
import {
    initialSubscriptionData,
    manualSubscriptionData,
    resolveEffectivePlan,
    trialDaysLeft,
} from "./entitlements"
import {
    calculatePlanMonthlyPrice,
    getPlanDefinition,
    type Plan,
    type SubscriptionStatus,
} from "./plans"
import type { AdminUserPlanDTO } from "@/types/billing"

export const SUBSCRIPTION_EVENT_KINDS = {
    TRIAL_STARTED: "TRIAL_STARTED",
    PLAN_ASSIGNED: "PLAN_ASSIGNED",
    SUBSCRIPTION_MIGRATED: "SUBSCRIPTION_MIGRATED",
    SEATS_CHANGED: "SEATS_CHANGED",
} as const

export type SubscriptionEventKind =
    (typeof SUBSCRIPTION_EVENT_KINDS)[keyof typeof SUBSCRIPTION_EVENT_KINDS]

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

export interface SubscriptionEventDTO {
    id: string
    kind: string
    actorEmail: string
    previousPlan: Plan | null
    newPlan: Plan | null
    previousStatus: SubscriptionStatus | null
    newStatus: SubscriptionStatus | null
    previousSeats: number | null
    newSeats: number | null
    createdAt: string
}

const subscriptionSelect = {
    id: true,
    workspaceId: true,
    plan: true,
    status: true,
    trialEndsAt: true,
    currentPeriodStart: true,
    currentPeriodEnd: true,
    canceledAt: true,
    grandfathered: true,
} as const

function isUniqueConstraintError(error: unknown): boolean {
    return (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
    )
}

/**
 * Devuelve la suscripción del workspace creando un trial de 14 días si aún no
 * existe. La migración de la Fase 3 backfillea los workspaces existentes como
 * PRO grandfathered; este camino cubre workspaces creados fuera de la app y
 * deja un evento de historial cuando inicia un trial.
 */
export async function ensureWorkspaceSubscription(
    workspaceId: string,
    now: Date = new Date()
): Promise<ResolvedWorkspaceSubscription["subscription"]> {
    const existing = await prisma.subscription.findUnique({
        where: { workspaceId },
        select: subscriptionSelect,
    })
    if (existing) return existing

    try {
        return await prisma.$transaction(async (tx) => {
            const subscription = await tx.subscription.create({
                data: {
                    workspaceId,
                    ...initialSubscriptionData(now),
                },
                select: subscriptionSelect,
            })
            const seats = await tx.membership.count({ where: { workspaceId } })
            await tx.subscriptionEvent.create({
                data: {
                    workspaceId,
                    actorEmail: "system:trial",
                    kind: SUBSCRIPTION_EVENT_KINDS.TRIAL_STARTED,
                    newPlan: subscription.plan,
                    newStatus: subscription.status,
                    newSeats: seats,
                    metadata: {
                        trialEndsAt: subscription.trialEndsAt?.toISOString() ?? null,
                    },
                },
            })
            return subscription
        })
    } catch (error) {
        if (isUniqueConstraintError(error)) {
            const raced = await prisma.subscription.findUnique({
                where: { workspaceId },
                select: subscriptionSelect,
            })
            if (raced) return raced
        }
        throw error
    }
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

export interface AssignWorkspacePlanOptions {
    now?: Date
    actorId?: string | null
    actorEmail?: string
    metadata?: Prisma.InputJsonValue
}

/**
 * Asignación manual desde staff/CLI: deja el plan activo, limpia el trial y
 * registra en `subscription_events` la transición completa (plan, estado y
 * asientos) dentro de la misma transacción que la suscripción.
 */
export async function assignWorkspacePlan(
    workspaceId: string,
    plan: Plan,
    options: AssignWorkspacePlanOptions = {}
) {
    const now = options.now ?? new Date()
    const data = manualSubscriptionData(plan, now)

    return prisma.$transaction(async (tx) => {
        const previous = await tx.subscription.findUnique({
            where: { workspaceId },
            select: { plan: true, status: true },
        })
        const updated = await tx.subscription.upsert({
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
        const seats = await tx.membership.count({ where: { workspaceId } })
        await tx.subscriptionEvent.create({
            data: {
                workspaceId,
                actorId: options.actorId ?? null,
                actorEmail: options.actorEmail ?? "system:plan",
                kind: SUBSCRIPTION_EVENT_KINDS.PLAN_ASSIGNED,
                previousPlan: previous?.plan ?? null,
                newPlan: updated.plan,
                previousStatus: previous?.status ?? null,
                newStatus: updated.status,
                previousSeats: seats,
                newSeats: seats,
                metadata: options.metadata,
            },
        })
        return updated
    })
}

/**
 * Registra un cambio en los asientos ocupados (invitación aceptada o miembro
 * expulsado). Es la base de la facturación por asiento de Agency.
 */
export async function recordSeatChange(
    tx: Prisma.TransactionClient,
    input: {
        workspaceId: string
        previousSeats: number
        newSeats: number
        actorId?: string | null
        actorEmail: string
        metadata?: Prisma.InputJsonValue
    }
): Promise<void> {
    if (input.previousSeats === input.newSeats) return

    const subscription = await tx.subscription.findUnique({
        where: { workspaceId: input.workspaceId },
        select: { plan: true, status: true },
    })
    if (!subscription) return

    await tx.subscriptionEvent.create({
        data: {
            workspaceId: input.workspaceId,
            actorId: input.actorId ?? null,
            actorEmail: input.actorEmail,
            kind: SUBSCRIPTION_EVENT_KINDS.SEATS_CHANGED,
            previousPlan: subscription.plan,
            newPlan: subscription.plan,
            previousStatus: subscription.status,
            newStatus: subscription.status,
            previousSeats: input.previousSeats,
            newSeats: input.newSeats,
            metadata: input.metadata,
        },
    })
}

export async function listSubscriptionEvents(
    workspaceId: string,
    limit = 10
): Promise<SubscriptionEventDTO[]> {
    const events = await prisma.subscriptionEvent.findMany({
        where: { workspaceId },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: limit,
        select: {
            id: true,
            kind: true,
            actorEmail: true,
            previousPlan: true,
            newPlan: true,
            previousStatus: true,
            newStatus: true,
            previousSeats: true,
            newSeats: true,
            createdAt: true,
        },
    })

    return events.map((event) => ({
        ...event,
        createdAt: event.createdAt.toISOString(),
    }))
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

export interface UserBillingContext {
    workspace: { id: string; name: string }
    /** true cuando la cuenta no tenía workspace y se le creó el personal. */
    fallback: boolean
}

/**
 * Fallback temporal para cuentas sin workspace: antes de resolver una
 * suscripción se asegura el workspace personal (con su trial Pro) para que una
 * cuenta legada o recién reparada nunca quede sin plan. El indicador `fallback`
 * permite auditar cuándo se activó este camino.
 */
export async function resolveUserBillingContext(user: {
    id: string
    name?: string | null
    email: string
}): Promise<UserBillingContext> {
    const existing = await getPrimaryWorkspaceForUser(user.id)
    if (existing) return { workspace: existing, fallback: false }
    const workspace = await ensurePrimaryWorkspaceForUser(user)
    return { workspace, fallback: true }
}

export async function getAdminUserPlan(
    userId: string,
    now: Date = new Date()
): Promise<AdminUserPlanDTO | null> {
    const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { id: true, name: true, email: true },
    })
    if (!user) return null

    const { workspace, fallback } = await resolveUserBillingContext(user)
    const [resolved, seats] = await Promise.all([
        resolveWorkspaceSubscription(workspace.id, now),
        prisma.membership.count({ where: { workspaceId: workspace.id } }),
    ])
    const billable = Math.max(1, seats)
    const definition = getPlanDefinition(resolved.effectivePlan)

    if (fallback) {
        console.info("billing_workspace_fallback", {
            userId: user.id,
            workspaceId: workspace.id,
        })
    }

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
        seats: billable,
        billingUnit: definition.billingUnit,
        monthlyPriceClp: calculatePlanMonthlyPrice(
            resolved.effectivePlan,
            billable
        ),
    }
}
