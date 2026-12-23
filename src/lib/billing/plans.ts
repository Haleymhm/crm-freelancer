/**
 * Catálogo de planes y límites del producto.
 *
 * Es un módulo puro (sin Prisma ni Next.js) para que la matriz de límites sea
 * la única fuente de verdad y se pueda probar sin base de datos.
 */

export const PLANS = ["FREE", "PRO", "AGENCY"] as const

export type Plan = (typeof PLANS)[number]

export function isPlan(value: unknown): value is Plan {
    return typeof value === "string" && (PLANS as readonly string[]).includes(value)
}

export const SUBSCRIPTION_STATUSES = [
    "ACTIVE",
    "TRIALING",
    "PAST_DUE",
    "CANCELED",
] as const

export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number]

export interface PlanLimits {
    /** Clientes totales del workspace. `null` = ilimitado. */
    clients: number | null
    /** Cotizaciones creadas en el mes calendario UTC. */
    quotesPerMonth: number | null
    /** Facturas creadas en el mes calendario UTC. */
    invoicesPerMonth: number | null
    /** Productos totales del workspace (incluye archivados). */
    products: number | null
    /** Correos registrados en el mes calendario UTC. */
    emailsPerMonth: number | null
    /** Exportaciones CSV creadas en el mes calendario UTC. */
    exportsPerMonth: number | null
    /** Miembros del workspace (propietario y colaboradores). */
    members: number
}

/** Unidad de cobro del plan: precio plano mensual o por asiento. */
export type BillingUnit = "flat" | "seat"

export interface PlanDefinition {
    id: Plan
    name: string
    /**
     * Precio mensual del plan llano o precio mensual de cada asiento cuando
     * `billingUnit` es `"seat"`. Los importes son CLP sin IVA.
     */
    priceClp: number
    billingUnit: BillingUnit
    priceLabel: string
    tagline: string
    limits: PlanLimits
    highlights: string[]
}

export const VAT_RATE = 19

export const PLAN_DEFINITIONS: Record<Plan, PlanDefinition> = {
    FREE: {
        id: "FREE",
        name: "Free",
        priceClp: 0,
        billingUnit: "flat",
        priceLabel: "$0",
        tagline: "Para probar el CRM y freelancers ocasionales.",
        limits: {
            clients: 5,
            quotesPerMonth: 3,
            invoicesPerMonth: 1,
            products: 5,
            emailsPerMonth: 20,
            exportsPerMonth: 3,
            members: 1,
        },
        highlights: [
            "5 clientes",
            "3 cotizaciones al mes",
            "1 factura al mes",
            "20 correos al mes",
        ],
    },
    PRO: {
        id: "PRO",
        name: "Pro",
        priceClp: 9900,
        billingUnit: "flat",
        priceLabel: "$9.900 / mes",
        tagline: "Para el freelancer activo que vive de cotizar y facturar.",
        limits: {
            clients: null,
            quotesPerMonth: 100,
            invoicesPerMonth: 50,
            products: null,
            emailsPerMonth: 500,
            exportsPerMonth: 100,
            members: 1,
        },
        highlights: [
            "Clientes y productos ilimitados",
            "100 cotizaciones y 50 facturas al mes",
            "500 correos al mes",
            "100 exportaciones al mes",
        ],
    },
    AGENCY: {
        id: "AGENCY",
        name: "Agency",
        priceClp: 4900,
        billingUnit: "seat",
        priceLabel: "$4.900 / asiento / mes",
        tagline: "Para agencias pequeñas que trabajan en equipo; pagas por asiento.",
        limits: {
            clients: null,
            quotesPerMonth: null,
            invoicesPerMonth: null,
            products: null,
            emailsPerMonth: 2000,
            exportsPerMonth: null,
            members: 5,
        },
        highlights: [
            "Hasta 5 miembros por workspace",
            "Precio por asiento: $4.900/mes",
            "Documentos, clientes y productos ilimitados",
            "2.000 correos al mes",
            "Exportaciones ilimitadas",
        ],
    },
}

export const PLAN_LIST: PlanDefinition[] = PLANS.map(
    (plan) => PLAN_DEFINITIONS[plan]
)

export function getPlanDefinition(plan: Plan): PlanDefinition {
    return PLAN_DEFINITIONS[plan]
}

export function formatLimitValue(limit: number | null): string {
    return limit === null ? "Ilimitado" : String(limit)
}

/** Un workspace nunca se cobra con menos de un asiento. */
export function billableSeats(seats: number | null | undefined): number {
    const normalized = Math.trunc(Number(seats))
    return Number.isFinite(normalized) && normalized > 0 ? normalized : 1
}

/** Precio mensual del plan en CLP sin IVA según los asientos ocupados. */
export function calculatePlanMonthlyPrice(
    plan: Plan,
    seats: number | null | undefined = 1
): number {
    const definition = PLAN_DEFINITIONS[plan]
    if (definition.billingUnit === "seat") {
        return definition.priceClp * billableSeats(seats)
    }
    return definition.priceClp
}

/** Precio unitario por asiento, o null si el plan es de precio plano. */
export function getSeatPrice(plan: Plan): number | null {
    const definition = PLAN_DEFINITIONS[plan]
    return definition.billingUnit === "seat" ? definition.priceClp : null
}

export function isSeatBasedPlan(plan: Plan): boolean {
    return PLAN_DEFINITIONS[plan].billingUnit === "seat"
}

export function isSubscriptionStatus(value: unknown): value is SubscriptionStatus {
    return (
        typeof value === "string" &&
        (SUBSCRIPTION_STATUSES as readonly string[]).includes(value)
    )
}
