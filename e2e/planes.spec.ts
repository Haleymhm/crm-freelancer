import { expect, test, type Page } from "@playwright/test"
import { PrismaClient } from "@prisma/client"
import {
    loginAsBillingUser,
    loginAsStaff,
} from "./helpers"
import {
    E2E_BILLING_CLIENT,
    E2E_BILLING_DEAL,
    E2E_BILLING_USER,
    futureIsoDate,
} from "./test-data"

test.describe.configure({ mode: "serial" })

function origin(): string {
    return process.env.E2E_BASE_URL ?? "http://127.0.0.1:3107"
}

function sameOriginHeaders(): Record<string, string> {
    const baseUrl = origin()
    return { Origin: baseUrl, Host: new URL(baseUrl).host }
}

function connect(): PrismaClient {
    const databaseUrl = process.env.E2E_DATABASE_URL
    if (!databaseUrl) {
        throw new Error("E2E_DATABASE_URL es obligatoria para esta prueba.")
    }
    return new PrismaClient({ datasources: { db: { url: databaseUrl } } })
}

interface LimitReachedBody {
    error: string
    code: string
    resource: string
    plan: string
    limit: number
    used: number
    cta: { label: string; href: string }
}

async function expectLimitReached(
    response: { status: () => number; json: () => Promise<unknown> },
    expected: { resource: string; plan: string; limit: number; used: number }
): Promise<LimitReachedBody> {
    expect(response.status()).toBe(402)
    const body = (await response.json()) as LimitReachedBody
    expect(body).toMatchObject({
        code: "LIMIT_REACHED",
        resource: expected.resource,
        plan: expected.plan,
        limit: expected.limit,
        used: expected.used,
        cta: { href: "/precios" },
    })
    expect(body.error).toContain("límite")
    return body
}

async function createClientViaApi(page: Page, name: string) {
    return page.request.post("/api/clientes", {
        headers: sameOriginHeaders(),
        data: { type: "PERSONA", name },
    })
}

async function createInvoiceViaApi(page: Page) {
    return page.request.post("/api/facturas", {
        headers: sameOriginHeaders(),
        data: {
            dealId: E2E_BILLING_DEAL.id,
            items: [
                {
                    description: "Servicio E2E",
                    quantity: 1,
                    unitPrice: 1000,
                    total: 1000,
                },
            ],
            taxRate: 19,
            dueDate: futureIsoDate(),
        },
    })
}

test.describe("Planes, cuotas y entitlements", () => {
    test("Free muestra el uso en el dashboard, precios CLP y el modal de upgrade", async ({
        page,
    }) => {
        await loginAsBillingUser(page)

        const usageCard = page.getByTestId("billing-usage-card")
        await expect(usageCard).toBeVisible()
        await expect(page.getByTestId("usage-clients")).toContainText("1 / 5")

        const nav = page.getByRole("navigation", { name: "Navegación principal" })
        await nav.getByRole("link", { name: "Precios", exact: true }).click()
        await expect(page).toHaveURL(/\/precios$/)
        await expect(
            page.getByRole("heading", { name: "Planes y precios", exact: true })
        ).toBeVisible()

        const proCard = page.getByTestId("plan-card-PRO")
        await expect(proCard).toContainText("9.900")
        await expect(proCard).toContainText("+ IVA 19%")
        const agencyCard = page.getByTestId("plan-card-AGENCY")
        await expect(agencyCard).toContainText("4.900")
        await expect(agencyCard).toContainText("asiento")
        await expect(page.getByTestId("plan-card-FREE")).toContainText("Tu plan actual")

        await proCard.getByRole("button", { name: "Elegir Pro", exact: true }).click()
        const dialog = page.getByRole("dialog", { name: "Mejorar a Pro" })
        await expect(dialog).toBeVisible()
        await expect(dialog).toContainText("El pago en línea llegará")
        await dialog.getByRole("button", { name: "Entendido", exact: true }).click()
        await expect(dialog).toBeHidden()
    })

    test("la API directa devuelve 402 LIMIT_REACHED en clientes, facturas y exportaciones", async ({
        page,
    }) => {
        await loginAsBillingUser(page)

        for (let index = 0; index < 4; index++) {
            const response = await createClientViaApi(
                page,
                `Cliente Límite ${index + 1}`
            )
            expect(response.status()).toBe(201)
        }

        const blockedClient = await createClientViaApi(page, "Cliente Límite 6")
        await expectLimitReached(blockedClient, {
            resource: "clients",
            plan: "FREE",
            limit: 5,
            used: 5,
        })

        const firstInvoice = await createInvoiceViaApi(page)
        expect(firstInvoice.status()).toBe(201)

        const blockedInvoice = await createInvoiceViaApi(page)
        await expectLimitReached(blockedInvoice, {
            resource: "invoices",
            plan: "FREE",
            limit: 1,
            used: 1,
        })

        for (let index = 0; index < 3; index++) {
            const exportResponse = await page.request.get(
                "/api/reportes/export?type=deals"
            )
            expect(exportResponse.status()).toBe(200)
        }

        const blockedExport = await page.request.get(
            "/api/reportes/export?type=deals"
        )
        await expectLimitReached(blockedExport, {
            resource: "exports",
            plan: "FREE",
            limit: 3,
            used: 3,
        })
    })

    test("el dashboard avisa que se alcanzó el 100% de las cuotas", async ({ page }) => {
        await loginAsBillingUser(page)

        const clientsUsage = page.getByTestId("usage-clients")
        await expect(clientsUsage).toContainText("5 / 5")
        await expect(clientsUsage).toContainText("Límite alcanzado")

        const invoicesUsage = page.getByTestId("usage-invoices")
        await expect(invoicesUsage).toContainText("1 / 1")
        await expect(invoicesUsage).toContainText("Límite alcanzado")

        const exportsUsage = page.getByTestId("usage-exports")
        await expect(exportsUsage).toContainText("3 / 3")
        await expect(exportsUsage).toContainText("Límite alcanzado")

        // La exportación agotada muestra un aviso con CTA en vez de abrir el JSON 402.
        await page.getByRole("link", { name: "Reportes", exact: true }).click()
        await expect(page).toHaveURL(/\/reportes/)
        await page.getByRole("link", { name: "Deals CSV", exact: true }).click()
        const alert = page.getByTestId("limit-reached-alert")
        await expect(alert).toBeVisible()
        await expect(alert).toContainText("Límite del plan alcanzado")
        await expect(alert).toContainText("Uso actual: 3 de 3")
        await expect(alert).toContainText("Plan Free")
        await expect(
            alert.getByRole("link", { name: "Mejorar plan", exact: true })
        ).toHaveAttribute("href", "/precios")
        await expect(page).toHaveURL(/\/reportes/)
    })

    test("staff asigna Pro manualmente y el workspace queda desbloqueado", async ({
        page,
    }) => {
        const prisma = connect()
        try {
            const billingUser = await prisma.user.findUniqueOrThrow({
                where: { email: E2E_BILLING_USER.email },
                select: {
                    id: true,
                    memberships: {
                        take: 1,
                        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
                        select: { workspaceId: true },
                    },
                },
            })
            const workspaceId = billingUser.memberships[0].workspaceId

            await loginAsStaff(page)
            await page.goto(`/admin/usuarios/${billingUser.id}`)
            await expect(
                page.getByRole("heading", { name: "Plan y facturación", exact: true })
            ).toBeVisible()

            const planSelect = page.getByLabel("Plan del workspace", { exact: true })
            await expect(planSelect).toHaveValue("FREE")
            await planSelect.selectOption("PRO")
            const [actionResponse] = await Promise.all([
                page.waitForResponse(
                    (candidate) =>
                        candidate.url().includes(`/api/admin/usuarios/${billingUser.id}/acciones`) &&
                        candidate.request().method() === "POST"
                ),
                page.getByRole("button", { name: "Guardar plan", exact: true }).click(),
            ])
            expect(actionResponse.status()).toBe(200)
            await expect(page.getByText("Plan actualizado", { exact: true })).toBeVisible()

            const subscription = await prisma.subscription.findUniqueOrThrow({
                where: { workspaceId },
                select: { plan: true, status: true, trialEndsAt: true },
            })
            expect(subscription).toEqual({
                plan: "PRO",
                status: "ACTIVE",
                trialEndsAt: null,
            })

            const audit = await prisma.adminAuditLog.findFirst({
                where: {
                    targetUserId: billingUser.id,
                    action: "PLAN_CHANGED",
                },
                orderBy: { createdAt: "desc" },
                select: { actorEmail: true, metadata: true },
            })
            expect(audit?.actorEmail).toBe("e2e.admin@example.invalid")
            expect(audit?.metadata).toMatchObject({ plan: "PRO", previousPlan: "FREE" })

            const subscriptionEvent =
                await prisma.subscriptionEvent.findFirst({
                    where: { workspaceId, kind: "PLAN_ASSIGNED" },
                    orderBy: { createdAt: "desc" },
                    select: {
                        previousPlan: true,
                        newPlan: true,
                        previousStatus: true,
                        newStatus: true,
                        newSeats: true,
                        actorEmail: true,
                    },
                })
            expect(subscriptionEvent).toEqual({
                previousPlan: "FREE",
                newPlan: "PRO",
                previousStatus: "ACTIVE",
                newStatus: "ACTIVE",
                newSeats: 1,
                actorEmail: "e2e.admin@example.invalid",
            })
            await expect(
                page.getByText("Plan asignado", { exact: false }).first()
            ).toBeVisible()

            await page.context().clearCookies()
            await loginAsBillingUser(page)
            await expect(page.getByTestId("billing-usage-card")).toContainText("Pro")
            await expect(page.getByTestId("usage-clients")).toContainText("5 / Ilimitado")

            // Con Pro, clientes deja de estar limitado: el sexto cliente entra.
            const unlockedClient = await createClientViaApi(page, "Cliente con Pro")
            expect(unlockedClient.status()).toBe(201)

            // Pro mantiene 1 miembro: invitar en un workspace de 1 miembro topa con 402.
            const inviteResponse = await page.request.post("/api/equipo/invitaciones", {
                headers: sameOriginHeaders(),
                data: {
                    email: "e2e.extra.member@example.invalid",
                    role: "MEMBER",
                },
            })
            const inviteBody = await expectLimitReached(inviteResponse, {
                resource: "members",
                plan: "PRO",
                limit: 1,
                used: 1,
            })
            expect(inviteBody.error).toContain("1 miembro")

            // El workspace base tiene los datos intactos.
            const baselineClient = await page.request.get(
                `/api/clientes/${E2E_BILLING_CLIENT.id}`
            )
            expect(baselineClient.status()).toBe(200)
        } finally {
            await prisma.$disconnect()
        }
    })
})
