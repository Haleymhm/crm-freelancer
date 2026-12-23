import type { BillingUnit, Plan, SubscriptionStatus } from "@/lib/billing/plans"
import type {
    UsageLevel,
    UsagePeriod,
    UsageResource,
} from "@/lib/billing/entitlements"

export interface BillingUsageItemDTO {
    resource: UsageResource
    label: string
    period: UsagePeriod
    used: number
    limit: number | null
    remaining: number | null
    percent: number | null
    level: UsageLevel
}

export interface BillingOverviewDTO {
    workspaceId: string
    workspaceName: string
    /** Plan cuyos límites se aplican ahora (resuelto, puede ser FREE por trial vencido). */
    effectivePlan: Plan
    /** Plan contractual guardado en la suscripción. */
    subscribedPlan: Plan
    status: SubscriptionStatus
    trialEndsAt: string | null
    trialDaysLeft: number
    grandfathered: boolean
    /** Asientos ocupados (miembros del workspace) para calcular el precio. */
    seats: number
    billingUnit: BillingUnit
    /** Precio mensual de lista en CLP sin IVA (por asiento en Agency). */
    monthlyPriceClp: number
    periodStart: string
    periodEnd: string
    usage: BillingUsageItemDTO[]
}

export interface AdminUserPlanDTO {
    workspaceId: string
    workspaceName: string
    /** Plan efectivo que se aplica hoy (trial vencido resuelve a FREE). */
    plan: Plan
    subscribedPlan: Plan
    status: SubscriptionStatus
    trialEndsAt: string | null
    grandfathered: boolean
    seats: number
    billingUnit: BillingUnit
    monthlyPriceClp: number
}
