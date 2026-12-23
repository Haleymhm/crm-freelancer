import { describe, expect, it, vi } from "vitest"
import {
    PLAN_DEFINITIONS,
    PLAN_LIST,
    PLANS,
    billableSeats,
    calculatePlanMonthlyPrice,
    formatLimitValue,
    getPlanDefinition,
    getSeatPrice,
    isPlan,
    isSeatBasedPlan,
} from "@/lib/billing/plans"
import {
    DAY_MS,
    RESOURCE_META,
    TRIAL_DAYS,
    USAGE_RESOURCES,
    WARNING_THRESHOLD,
    buildLimitReachedPayload,
    evaluateResourceLimit,
    freeSubscriptionData,
    getPlanLimit,
    grandfatheredProSubscriptionData,
    initialSubscriptionData,
    manualSubscriptionData,
    periodBounds,
    resolveEffectivePlan,
    trialDaysLeft,
} from "@/lib/billing/entitlements"
import { parseLimitReached, readLimitReached } from "@/lib/billing/limit-reached"

const NOW = new Date("2026-12-16T12:00:00.000Z")

describe("catálogo de planes", () => {
    it("define Free, Pro y Agency con sus precios CLP", () => {
        expect(PLANS).toEqual(["FREE", "PRO", "AGENCY"])
        expect(PLAN_LIST).toHaveLength(3)
        expect(getPlanDefinition("FREE").priceClp).toBe(0)
        expect(getPlanDefinition("PRO").priceClp).toBe(9900)
        expect(getPlanDefinition("AGENCY").priceClp).toBe(4900)
        expect(isPlan("PRO")).toBe(true)
        expect(isPlan("ENTERPRISE")).toBe(false)
    })

    it("cobra Agency por asiento ocupado con un mínimo de uno", () => {
        expect(isSeatBasedPlan("FREE")).toBe(false)
        expect(isSeatBasedPlan("PRO")).toBe(false)
        expect(isSeatBasedPlan("AGENCY")).toBe(true)
        expect(getSeatPrice("AGENCY")).toBe(4900)
        expect(getSeatPrice("PRO")).toBeNull()
        expect(PLAN_DEFINITIONS.AGENCY.priceLabel).toContain("asiento")

        expect(billableSeats(0)).toBe(1)
        expect(billableSeats(-3)).toBe(1)
        expect(billableSeats(3.9)).toBe(3)
        expect(calculatePlanMonthlyPrice("AGENCY", 1)).toBe(4900)
        expect(calculatePlanMonthlyPrice("AGENCY", 5)).toBe(24500)
        expect(calculatePlanMonthlyPrice("AGENCY", 0)).toBe(4900)
        expect(calculatePlanMonthlyPrice("PRO", 5)).toBe(9900)
        expect(calculatePlanMonthlyPrice("FREE", 5)).toBe(0)
    })

    it("fija los límites comerciales acordados", () => {
        expect(PLAN_DEFINITIONS.FREE.limits).toEqual({
            clients: 5,
            quotesPerMonth: 3,
            invoicesPerMonth: 1,
            products: 5,
            emailsPerMonth: 20,
            exportsPerMonth: 3,
            members: 1,
        })
        expect(PLAN_DEFINITIONS.PRO.limits).toEqual({
            clients: null,
            quotesPerMonth: 100,
            invoicesPerMonth: 50,
            products: null,
            emailsPerMonth: 500,
            exportsPerMonth: 100,
            members: 1,
        })
        expect(PLAN_DEFINITIONS.AGENCY.limits).toEqual({
            clients: null,
            quotesPerMonth: null,
            invoicesPerMonth: null,
            products: null,
            emailsPerMonth: 2000,
            exportsPerMonth: null,
            members: 5,
        })
    })

    it("expone todos los recursos con formato legible", () => {
        for (const plan of PLANS) {
            for (const resource of USAGE_RESOURCES) {
                expect(getPlanLimit(plan, resource)).toBe(
                    PLAN_DEFINITIONS[plan].limits[RESOURCE_META[resource].limitKey]
                )
            }
        }
        expect(formatLimitValue(null)).toBe("Ilimitado")
        expect(formatLimitValue(5)).toBe("5")
    })
})

describe("ventana y suscripciones", () => {
    it("usa el mes calendario UTC incluso en el cambio de año", () => {
        const period = periodBounds(new Date("2026-12-16T23:59:59.000Z"))
        expect(period.start.toISOString()).toBe("2026-12-01T00:00:00.000Z")
        expect(period.end.toISOString()).toBe("2027-01-01T00:00:00.000Z")
    })

    it("crea un trial Pro de 14 días para workspaces nuevos", () => {
        const data = initialSubscriptionData(NOW)
        expect(TRIAL_DAYS).toBe(14)
        expect(data.plan).toBe("PRO")
        expect(data.status).toBe("TRIALING")
        expect(data.trialEndsAt?.toISOString()).toBe(
            new Date(NOW.getTime() + 14 * DAY_MS).toISOString()
        )
        expect(data.grandfathered).toBe(false)
    })

    it("marca a los workspaces legados como Pro grandfathered activo", () => {
        const data = grandfatheredProSubscriptionData(NOW)
        expect(data.plan).toBe("PRO")
        expect(data.status).toBe("ACTIVE")
        expect(data.trialEndsAt).toBeNull()
        expect(data.grandfathered).toBe(true)
        expect(data.currentPeriodStart.toISOString()).toBe(
            "2026-12-01T00:00:00.000Z"
        )
        expect(data.currentPeriodEnd.toISOString()).toBe(
            "2027-01-01T00:00:00.000Z"
        )
    })

    it("la asignación manual deja el plan activo y sin trial", () => {
        const data = manualSubscriptionData("AGENCY", NOW)
        expect(data).toMatchObject({
            plan: "AGENCY",
            status: "ACTIVE",
            trialEndsAt: null,
            canceledAt: null,
            grandfathered: false,
        })
        expect(freeSubscriptionData(NOW)).toMatchObject({
            plan: "FREE",
            status: "ACTIVE",
            trialEndsAt: null,
        })
    })
})

describe("plan efectivo y trial", () => {
    it("respeta el plan activo", () => {
        expect(resolveEffectivePlan(null, NOW)).toBe("FREE")
        expect(
            resolveEffectivePlan({ plan: "PRO", status: "ACTIVE" }, NOW)
        ).toBe("PRO")
        expect(
            resolveEffectivePlan({ plan: "AGENCY", status: "ACTIVE" }, NOW)
        ).toBe("AGENCY")
        expect(resolveEffectivePlan({ plan: "FREE", status: "ACTIVE" }, NOW)).toBe(
            "FREE"
        )
    })

    it("un trial vigente aplica el plan Pro y al vencer cae a Free", () => {
        const trial = initialSubscriptionData(NOW)
        expect(resolveEffectivePlan(trial, NOW)).toBe("PRO")
        expect(
            resolveEffectivePlan(trial, new Date(trial.trialEndsAt!.getTime() - 1))
        ).toBe("PRO")
        expect(resolveEffectivePlan(trial, trial.trialEndsAt!)).toBe("FREE")
        expect(
            resolveEffectivePlan(trial, new Date(trial.trialEndsAt!.getTime() + 1))
        ).toBe("FREE")
        expect(
            resolveEffectivePlan(
                { plan: "PRO", status: "TRIALING", trialEndsAt: null },
                NOW
            )
        ).toBe("FREE")
    })

    it("impago o cancelación bloquean límites de pago en esta fase", () => {
        expect(
            resolveEffectivePlan({ plan: "PRO", status: "PAST_DUE" }, NOW)
        ).toBe("FREE")
        expect(
            resolveEffectivePlan({ plan: "AGENCY", status: "CANCELED" }, NOW)
        ).toBe("FREE")
    })

    it("calcula los días restantes de trial", () => {
        const trial = initialSubscriptionData(NOW)
        expect(trialDaysLeft(trial, NOW)).toBe(14)
        expect(
            trialDaysLeft(trial, new Date(NOW.getTime() + 13.2 * DAY_MS))
        ).toBe(1)
        expect(trialDaysLeft(trial, trial.trialEndsAt!)).toBe(0)
        expect(
            trialDaysLeft({ status: "ACTIVE", trialEndsAt: trial.trialEndsAt }, NOW)
        ).toBe(0)
        expect(trialDaysLeft(null, NOW)).toBe(0)
    })
})

describe("reconocimiento de respuestas 402 en cliente", () => {
    const payload = {
        error: "Alcanzaste el límite.",
        code: "LIMIT_REACHED",
        resource: "exports",
        plan: "FREE",
        limit: 3,
        used: 3,
        cta: { label: "Mejorar plan", href: "/precios" },
    }

    it("extrae un payload LIMIT_REACHED completo y descarta otros errores", () => {
        expect(parseLimitReached(payload)).toEqual(payload)
        expect(parseLimitReached(null)).toBeNull()
        expect(parseLimitReached("texto")).toBeNull()
        expect(parseLimitReached({ error: "No autorizado" })).toBeNull()
        expect(parseLimitReached({ ...payload, cta: null })).toBeNull()
        expect(parseLimitReached({ ...payload, limit: "3" })).toBeNull()
    })

    it("solo lee el cuerpo en respuestas 402", async () => {
        const json = vi.fn(async () => payload)
        const response = { status: 400, json } as unknown as Response
        expect(await readLimitReached(response)).toBeNull()
        expect(json).not.toHaveBeenCalled()

        const limit = await readLimitReached({
            status: 402,
            json,
        } as unknown as Response)
        expect(limit).toEqual(payload)
        expect(json).toHaveBeenCalledTimes(1)
    })
})

describe("evaluación de límites y respuesta 402", () => {
    it("permite consumir por debajo del límite y avisa desde el 80%", () => {
        expect(WARNING_THRESHOLD).toBe(80)
        const atStart = evaluateResourceLimit("FREE", "clients", 0)
        expect(atStart).toMatchObject({
            allowed: true,
            used: 0,
            limit: 5,
            remaining: 5,
            percent: 0,
            level: "ok",
        })

        const atFour = evaluateResourceLimit("FREE", "clients", 4)
        expect(atFour).toMatchObject({
            allowed: true,
            percent: 80,
            remaining: 1,
            level: "warning",
        })
    })

    it("bloquea al llegar al 100% sin ocultar el consumo real", () => {
        const atLimit = evaluateResourceLimit("FREE", "invoices", 1)
        expect(atLimit).toMatchObject({
            allowed: false,
            used: 1,
            limit: 1,
            remaining: 0,
            percent: 100,
            level: "exceeded",
        })

        const overLimit = evaluateResourceLimit("FREE", "quotes", 7)
        expect(overLimit).toMatchObject({
            allowed: false,
            used: 7,
            limit: 3,
            remaining: 0,
            percent: 100,
            level: "exceeded",
        })
    })

    it("los recursos ilimitados nunca bloquean", () => {
        const evaluation = evaluateResourceLimit("PRO", "clients", 99999)
        expect(evaluation).toMatchObject({
            allowed: true,
            limit: null,
            remaining: null,
            percent: null,
            level: "ok",
        })
        expect(
            evaluateResourceLimit("AGENCY", "quotes", 50000).allowed
        ).toBe(true)
    })

    it("construye el cuerpo uniforme con limit, used, plan y CTA", () => {
        const evaluation = evaluateResourceLimit("FREE", "clients", 5)
        expect(evaluation.allowed).toBe(false)
        const payload = buildLimitReachedPayload(evaluation)
        expect(payload).toMatchObject({
            code: "LIMIT_REACHED",
            resource: "clients",
            plan: "FREE",
            limit: 5,
            used: 5,
            cta: { label: "Mejorar plan", href: "/precios" },
        })
        expect(payload.error).toContain("5 clientes")
        expect(payload.error).toContain("plan Free")

        const memberPayload = buildLimitReachedPayload(
            evaluateResourceLimit("FREE", "members", 1)
        )
        expect(memberPayload.error).toContain("1 miembro")
    })
})
