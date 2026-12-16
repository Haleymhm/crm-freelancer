import {
    PLAN_DEFINITIONS,
    isPlan,
    type Plan,
    type PlanLimits,
    type SubscriptionStatus,
} from "./plans"

/**
 * Reglas puras de planes, trial y cuotas. No consulta la base de datos: recibe
 * la suscripción y el consumo ya resueltos para poder probarlas aisladas.
 */

export const TRIAL_DAYS = 14
export const DAY_MS = 24 * 60 * 60 * 1000
export const WARNING_THRESHOLD = 80

export const USAGE_RESOURCES = [
    "clients",
    "quotes",
    "invoices",
    "products",
    "emails",
    "exports",
    "members",
] as const

export type UsageResource = (typeof USAGE_RESOURCES)[number]

export type UsagePeriod = "month" | "total"

export interface ResourceMeta {
    label: string
    limitKey: keyof PlanLimits
    period: UsagePeriod
    unitSingular: string
    unitPlural: string
}

export const RESOURCE_META: Record<UsageResource, ResourceMeta> = {
    clients: {
        label: "Clientes",
        limitKey: "clients",
        period: "total",
        unitSingular: "cliente",
        unitPlural: "clientes",
    },
    quotes: {
        label: "Cotizaciones (mes)",
        limitKey: "quotesPerMonth",
        period: "month",
        unitSingular: "cotización al mes",
        unitPlural: "cotizaciones al mes",
    },
    invoices: {
        label: "Facturas (mes)",
        limitKey: "invoicesPerMonth",
        period: "month",
        unitSingular: "factura al mes",
        unitPlural: "facturas al mes",
    },
    products: {
        label: "Productos",
        limitKey: "products",
        period: "total",
        unitSingular: "producto",
        unitPlural: "productos",
    },
    emails: {
        label: "Correos (mes)",
        limitKey: "emailsPerMonth",
        period: "month",
        unitSingular: "correo al mes",
        unitPlural: "correos al mes",
    },
    exports: {
        label: "Exportaciones (mes)",
        limitKey: "exportsPerMonth",
        period: "month",
        unitSingular: "exportación al mes",
        unitPlural: "exportaciones al mes",
    },
    members: {
        label: "Miembros",
        limitKey: "members",
        period: "total",
        unitSingular: "miembro",
        unitPlural: "miembros",
    },
}

export interface SubscriptionLike {
    plan: Plan | string
    status: SubscriptionStatus | string
    trialEndsAt?: Date | string | null
    grandfathered?: boolean
}

export interface PeriodBounds {
    start: Date
    end: Date
}

/** Ventana del mes calendario UTC usada por las cuotas mensuales. */
export function periodBounds(now: Date = new Date()): PeriodBounds {
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))
    const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1))
    return { start, end }
}

/**
 * Suscripción inicial de un workspace nuevo: prueba de 14 días con límites de
 * Pro. Al caducar el trial, `resolveEffectivePlan` la resuelve como Free.
 */
export function initialSubscriptionData(now: Date = new Date()) {
    const trialEndsAt = new Date(now.getTime() + TRIAL_DAYS * DAY_MS)
    return {
        plan: "PRO" as Plan,
        status: "TRIALING" as SubscriptionStatus,
        trialEndsAt,
        currentPeriodStart: now,
        currentPeriodEnd: trialEndsAt,
        canceledAt: null as Date | null,
        grandfathered: false,
    }
}

/** Suscripción Free activa para workspaces legados sin fila de suscripción. */
export function freeSubscriptionData(now: Date = new Date()) {
    const period = periodBounds(now)
    return {
        plan: "FREE" as Plan,
        status: "ACTIVE" as SubscriptionStatus,
        trialEndsAt: null as Date | null,
        currentPeriodStart: period.start,
        currentPeriodEnd: period.end,
        canceledAt: null as Date | null,
        grandfathered: false,
    }
}

/** Asignación manual de un plan por staff: activo, sin trial ni grandfathering. */
export function manualSubscriptionData(plan: Plan, now: Date = new Date()) {
    const period = periodBounds(now)
    return {
        plan,
        status: "ACTIVE" as SubscriptionStatus,
        trialEndsAt: null as Date | null,
        currentPeriodStart: period.start,
        currentPeriodEnd: period.end,
        canceledAt: null as Date | null,
        grandfathered: false,
    }
}

/** Suscripción Pro de un workspace legado (grandfathered). */
export function grandfatheredProSubscriptionData(now: Date = new Date()) {
    const period = periodBounds(now)
    return {
        plan: "PRO" as Plan,
        status: "ACTIVE" as SubscriptionStatus,
        trialEndsAt: null as Date | null,
        currentPeriodStart: period.start,
        currentPeriodEnd: period.end,
        canceledAt: null as Date | null,
        grandfathered: true,
    }
}

/**
 * Plan que rige realmente la cuota. Un trial venció -> Free; estados de pago
 * pendiente o cancelado también caen a Free en esta fase (Stripe llega en 4a).
 */
export function resolveEffectivePlan(
    subscription: SubscriptionLike | null | undefined,
    now: Date = new Date()
): Plan {
    if (!subscription || !isPlan(subscription.plan)) return "FREE"

    if (subscription.status === "ACTIVE") {
        return subscription.plan
    }

    if (subscription.status === "TRIALING") {
        if (!subscription.trialEndsAt) return "FREE"
        const endsAt = new Date(subscription.trialEndsAt).getTime()
        return Number.isFinite(endsAt) && endsAt > now.getTime()
            ? subscription.plan
            : "FREE"
    }

    return "FREE"
}

export function trialDaysLeft(
    subscription: Pick<SubscriptionLike, "status" | "trialEndsAt"> | null | undefined,
    now: Date = new Date()
): number {
    if (!subscription || subscription.status !== "TRIALING" || !subscription.trialEndsAt) {
        return 0
    }
    const endsAt = new Date(subscription.trialEndsAt).getTime()
    if (!Number.isFinite(endsAt) || endsAt <= now.getTime()) return 0
    return Math.ceil((endsAt - now.getTime()) / DAY_MS)
}

export function getPlanLimit(plan: Plan, resource: UsageResource): number | null {
    const meta = RESOURCE_META[resource]
    return PLAN_DEFINITIONS[plan].limits[meta.limitKey]
}

export type UsageLevel = "ok" | "warning" | "exceeded"

export interface LimitEvaluation {
    allowed: boolean
    resource: UsageResource
    plan: Plan
    used: number
    limit: number | null
    remaining: number | null
    /** Porcentaje redondeado y acotado a 100; `null` si el límite es ilimitado. */
    percent: number | null
    level: UsageLevel
}

/**
 * Evalúa el consumo contra el límite del plan. Al 80% avisa; al 100% bloquea.
 */
export function evaluateResourceLimit(
    plan: Plan,
    resource: UsageResource,
    used: number
): LimitEvaluation {
    const safeUsed = Math.max(0, Math.trunc(used))
    const limit = getPlanLimit(plan, resource)

    if (limit === null) {
        return {
            allowed: true,
            resource,
            plan,
            used: safeUsed,
            limit: null,
            remaining: null,
            percent: null,
            level: "ok",
        }
    }

    const allowed = safeUsed < limit
    const remaining = Math.max(0, limit - safeUsed)
    const percent =
        limit <= 0 ? 100 : Math.min(100, Math.round((safeUsed / limit) * 100))
    const level: UsageLevel = !allowed
        ? "exceeded"
        : percent >= WARNING_THRESHOLD
          ? "warning"
          : "ok"

    return {
        allowed,
        resource,
        plan,
        used: safeUsed,
        limit,
        remaining,
        percent,
        level,
    }
}

export interface LimitReachedPayload {
    error: string
    code: "LIMIT_REACHED"
    resource: UsageResource
    plan: Plan
    limit: number
    used: number
    cta: {
        label: string
        href: string
    }
}

/**
 * Cuerpo uniforme del 402. La UI y los tests dependen de esta forma estable:
 * limit, used, plan y CTA además del código LIMIT_REACHED.
 */
export function buildLimitReachedPayload(
    evaluation: LimitEvaluation
): LimitReachedPayload {
    const { resource, plan, used } = evaluation
    const limit = evaluation.limit ?? 0
    const meta = RESOURCE_META[resource]
    const planName = PLAN_DEFINITIONS[plan].name
    const unit = limit === 1 ? meta.unitSingular : meta.unitPlural

    return {
        error: `Alcanzaste el límite de ${limit} ${unit} del plan ${planName}. Mejora tu plan para continuar.`,
        code: "LIMIT_REACHED",
        resource,
        plan,
        limit,
        used,
        cta: {
            label: "Mejorar plan",
            href: "/precios",
        },
    }
}
