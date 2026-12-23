import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => {
    const tx = {
        subscription: { findUnique: vi.fn(), upsert: vi.fn(), create: vi.fn() },
        membership: { count: vi.fn() },
        subscriptionEvent: { create: vi.fn() },
    }
    return {
        tx,
        userFindUnique: vi.fn(),
        membershipFindFirst: vi.fn(),
        membershipCount: vi.fn(),
        workspaceFindUniqueOrThrow: vi.fn(),
        subscriptionFindUnique: vi.fn(),
        subscriptionFindMany: vi.fn(),
        ensurePersonalWorkspace: vi.fn(),
        transaction: vi.fn(),
    }
})

vi.mock("@/lib/prisma", () => ({
    prisma: {
        user: { findUnique: mocks.userFindUnique },
        membership: {
            findFirst: mocks.membershipFindFirst,
            count: mocks.membershipCount,
        },
        workspace: { findUniqueOrThrow: mocks.workspaceFindUniqueOrThrow },
        subscription: { findUnique: mocks.subscriptionFindUnique },
        subscriptionEvent: { findMany: mocks.subscriptionFindMany },
        $transaction: mocks.transaction,
    },
}))

vi.mock("@/lib/workspaces/service", () => ({
    ensurePersonalWorkspace: mocks.ensurePersonalWorkspace,
}))

import {
    SUBSCRIPTION_EVENT_KINDS,
    assignWorkspacePlan,
    getAdminUserPlan,
    listSubscriptionEvents,
} from "@/lib/billing/subscription"

const NOW = new Date("2026-12-23T12:00:00.000Z")

function existingSubscription(overrides: Record<string, unknown> = {}) {
    return {
        id: "sub-1",
        workspaceId: "w1",
        plan: "AGENCY" as const,
        status: "ACTIVE" as const,
        trialEndsAt: null,
        currentPeriodStart: new Date("2026-12-01T00:00:00.000Z"),
        currentPeriodEnd: new Date("2027-01-01T00:00:00.000Z"),
        canceledAt: null,
        grandfathered: false,
        ...overrides,
    }
}

beforeEach(() => {
    vi.clearAllMocks()
    mocks.transaction.mockImplementation(async (arg: unknown) => {
        if (typeof arg === "function") return arg(mocks.tx)
        return Promise.all(arg as Promise<unknown>[])
    })
})

describe("getAdminUserPlan (billing por workspace)", () => {
    it("calcula el precio de Agency por asiento y expone el workspace primario", async () => {
        mocks.userFindUnique.mockResolvedValue({
            id: "u1",
            name: "Ana",
            email: "ana@x.cl",
        })
        mocks.membershipFindFirst.mockResolvedValue({
            workspace: { id: "w1", name: "Agencia Ana" },
        })
        mocks.subscriptionFindUnique.mockResolvedValue(existingSubscription())
        mocks.membershipCount.mockResolvedValue(3)

        const plan = await getAdminUserPlan("u1", NOW)

        expect(plan).toMatchObject({
            workspaceId: "w1",
            workspaceName: "Agencia Ana",
            plan: "AGENCY",
            status: "ACTIVE",
            seats: 3,
            billingUnit: "seat",
            monthlyPriceClp: 14700,
        })
        expect(mocks.ensurePersonalWorkspace).not.toHaveBeenCalled()
    })

    it("activa el fallback temporal creando el workspace y su trial si la cuenta no tiene", async () => {
        mocks.userFindUnique.mockResolvedValue({
            id: "u2",
            name: "Luis",
            email: "luis@x.cl",
        })
        mocks.membershipFindFirst.mockResolvedValue(null)
        mocks.ensurePersonalWorkspace.mockResolvedValue("w-nuevo")
        mocks.workspaceFindUniqueOrThrow.mockResolvedValue({
            id: "w-nuevo",
            name: "Luis",
        })
        mocks.subscriptionFindUnique.mockResolvedValue(null)
        mocks.tx.subscription.create.mockResolvedValue(
            existingSubscription({
                id: "sub-nuevo",
                workspaceId: "w-nuevo",
                plan: "PRO",
                status: "TRIALING",
                trialEndsAt: new Date("2027-01-06T12:00:00.000Z"),
            })
        )
        mocks.tx.membership.count.mockResolvedValue(1)
        mocks.tx.subscriptionEvent.create.mockResolvedValue({ id: "event-1" })
        mocks.membershipCount.mockResolvedValue(1)

        const plan = await getAdminUserPlan("u2", NOW)

        expect(mocks.ensurePersonalWorkspace).toHaveBeenCalledWith({
            id: "u2",
            name: "Luis",
            email: "luis@x.cl",
        })
        expect(mocks.tx.subscriptionEvent.create).toHaveBeenCalledWith(
            expect.objectContaining({
                data: expect.objectContaining({
                    workspaceId: "w-nuevo",
                    kind: SUBSCRIPTION_EVENT_KINDS.TRIAL_STARTED,
                    newPlan: "PRO",
                    newStatus: "TRIALING",
                    newSeats: 1,
                }),
            })
        )
        expect(plan).toMatchObject({
            workspaceId: "w-nuevo",
            plan: "PRO",
            subscribedPlan: "PRO",
            status: "TRIALING",
            seats: 1,
            billingUnit: "flat",
            monthlyPriceClp: 9900,
        })
    })
})

describe("historial de suscripción", () => {
    it("asignar un plan guarda el evento con actor y estado previo en la misma transacción", async () => {
        mocks.tx.subscription.findUnique.mockResolvedValue({
            plan: "FREE",
            status: "ACTIVE",
        })
        mocks.tx.subscription.upsert.mockResolvedValue({
            id: "sub-1",
            workspaceId: "w1",
            plan: "PRO",
            status: "ACTIVE",
            trialEndsAt: null,
            grandfathered: false,
        })
        mocks.tx.membership.count.mockResolvedValue(2)
        mocks.tx.subscriptionEvent.create.mockResolvedValue({ id: "event-2" })

        const updated = await assignWorkspacePlan("w1", "PRO", {
            now: NOW,
            actorId: "staff-1",
            actorEmail: "staff@x.cl",
            metadata: { source: "admin_backoffice" },
        })

        expect(updated.plan).toBe("PRO")
        expect(mocks.tx.subscriptionEvent.create).toHaveBeenCalledWith({
            data: expect.objectContaining({
                workspaceId: "w1",
                actorId: "staff-1",
                actorEmail: "staff@x.cl",
                kind: SUBSCRIPTION_EVENT_KINDS.PLAN_ASSIGNED,
                previousPlan: "FREE",
                newPlan: "PRO",
                previousStatus: "ACTIVE",
                newStatus: "ACTIVE",
                previousSeats: 2,
                newSeats: 2,
                metadata: { source: "admin_backoffice" },
            }),
        })
        expect(mocks.transaction).toHaveBeenCalledTimes(1)
    })

    it("lista los eventos serializando la fecha y respetando el límite", async () => {
        mocks.subscriptionFindMany.mockResolvedValue([
            {
                id: "e1",
                kind: "SUBSCRIPTION_MIGRATED",
                actorEmail: "migration:fase7_4",
                previousPlan: null,
                newPlan: "PRO",
                previousStatus: null,
                newStatus: "ACTIVE",
                previousSeats: null,
                newSeats: 1,
                createdAt: NOW,
            },
        ])

        const events = await listSubscriptionEvents("w1", 5)

        expect(mocks.subscriptionFindMany).toHaveBeenCalledWith(
            expect.objectContaining({ where: { workspaceId: "w1" }, take: 5 })
        )
        expect(events).toEqual([
            {
                id: "e1",
                kind: "SUBSCRIPTION_MIGRATED",
                actorEmail: "migration:fase7_4",
                previousPlan: null,
                newPlan: "PRO",
                previousStatus: null,
                newStatus: "ACTIVE",
                previousSeats: null,
                newSeats: 1,
                createdAt: NOW.toISOString(),
            },
        ])
    })
})
