import { expect, test, type Page } from "@playwright/test"
import { PrismaClient } from "@prisma/client"
import { loginAsE2eUser } from "./helpers"
import { E2E_BASELINE_CLIENT, E2E_TEST_USER } from "./test-data"

/**
 * La 7.1 no cambia la UI: el workspace es invisible todavía. La prueba
 * comprueba el efecto real en la base de datos a través de la API de registro,
 * que es el punto donde una cuenta nueva debe quedar con su workspace.
 */
function connect(): PrismaClient {
    const databaseUrl = process.env.E2E_DATABASE_URL
    if (!databaseUrl) {
        throw new Error("E2E_DATABASE_URL es obligatoria para esta prueba.")
    }
    return new PrismaClient({ datasources: { db: { url: databaseUrl } } })
}

interface OtherWorkspaceFixture {
    userId: string
    primaryWorkspaceId: string
    workspaceId: string
    clientId: string
    clientName: string
}

/**
 * Crea un segundo workspace para el usuario E2E con un cliente propio. El
 * registro comparte `userId` con el workspace principal a propósito: solo el
 * `workspaceId` los separa, así que una fuga entre tenants se notaría.
 */
async function seedOtherWorkspace(
    prisma: PrismaClient,
    suffix: string
): Promise<OtherWorkspaceFixture> {
    const user = await prisma.user.findUniqueOrThrow({
        where: { email: E2E_TEST_USER.email },
        select: {
            id: true,
            memberships: {
                orderBy: [{ createdAt: "asc" }, { id: "asc" }],
                select: { workspaceId: true },
            },
        },
    })

    const primaryWorkspaceId = user.memberships[0]?.workspaceId
    if (!primaryWorkspaceId) {
        throw new Error("El usuario E2E no tiene workspace principal.")
    }

    const workspace = await prisma.workspace.create({
        data: {
            name: `Workspace Secundario ${suffix}`,
            slug: `workspace-secundario-${suffix}`,
        },
    })

    await prisma.membership.create({
        data: {
            workspaceId: workspace.id,
            userId: user.id,
            role: "MEMBER",
        },
    })

    const clientId = `e2e-client-otro-${suffix}`
    const clientName = `Cliente Otro Workspace ${suffix}`

    await prisma.client.create({
        data: {
            id: clientId,
            userId: user.id,
            workspaceId: workspace.id,
            name: clientName,
            type: "PERSONA",
        },
    })

    return {
        userId: user.id,
        primaryWorkspaceId,
        workspaceId: workspace.id,
        clientId,
        clientName,
    }
}

async function cleanupOtherWorkspace(
    prisma: PrismaClient,
    fixture: OtherWorkspaceFixture
): Promise<void> {
    await prisma.client.deleteMany({ where: { workspaceId: fixture.workspaceId } })
    await prisma.membership.deleteMany({
        where: { workspaceId: fixture.workspaceId, userId: fixture.userId },
    })
    await prisma.workspace.deleteMany({ where: { id: fixture.workspaceId } })
}

async function listClientNames(page: Page): Promise<string[]> {
    const response = await page.request.get("/api/clientes?limit=100")
    expect(response.status()).toBe(200)
    const body = (await response.json()) as { items: { name: string }[] }
    return body.items.map((item) => item.name)
}

test.describe("Workspaces", () => {
    test("un registro nuevo crea su workspace personal con rol OWNER", async ({
        page,
        request,
    }) => {
        const prisma = connect()
        const email = `e2e.workspace.${Date.now()}@example.invalid`
        const origin = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3107"

        try {
            const response = await request.post("/api/registro", {
                headers: {
                    // La API exige same-origin: el Origin debe coincidir con el host.
                    Origin: origin,
                    Host: new URL(origin).host,
                },
                data: {
                    name: "Usuario Workspace E2E",
                    email,
                    password: "E2E-Workspace-Password-2026!",
                },
            })

            expect(response.status()).toBe(202)

            const user = await prisma.user.findUnique({
                where: { email },
                select: {
                    id: true,
                    memberships: {
                        select: {
                            role: true,
                            workspace: {
                                select: {
                                    id: true,
                                    name: true,
                                    slug: true,
                                    subscription: {
                                        select: {
                                            plan: true,
                                            status: true,
                                            trialEndsAt: true,
                                            grandfathered: true,
                                        },
                                    },
                                },
                            },
                        },
                    },
                },
            })

            expect(user).not.toBeNull()
            expect(user?.memberships).toHaveLength(1)
            expect(user?.memberships[0]?.role).toBe("OWNER")
            expect(user?.memberships[0]?.workspace.name).toBe("Usuario Workspace E2E")
            expect(user?.memberships[0]?.workspace.slug).toMatch(
                /^usuario-workspace-e2e-[0-9a-f]{8}$/
            )

            const subscription = user?.memberships[0]?.workspace.subscription
            expect(subscription?.plan).toBe("PRO")
            expect(subscription?.status).toBe("TRIALING")
            expect(subscription?.grandfathered).toBe(false)
            const trialDays =
                (subscription!.trialEndsAt!.getTime() - Date.now()) /
                (24 * 60 * 60 * 1000)
            expect(trialDays).toBeGreaterThan(13)
            expect(trialDays).toBeLessThanOrEqual(14)

            // La página de registro sigue funcionando con normalidad.
            await page.goto("/registro")
            await expect(page.getByRole("heading", { name: "Crear Cuenta" })).toBeVisible()
        } finally {
            await prisma.user.deleteMany({ where: { email } })
            await prisma.$disconnect()
        }
    })

    test("aísla los registros de otro workspace en lecturas y API", async ({ page }) => {
        const prisma = connect()
        const suffix = `${Date.now()}-${Math.random().toString(16).slice(2, 6)}`
        let fixture: OtherWorkspaceFixture | null = null

        try {
            fixture = await seedOtherWorkspace(prisma, suffix)

            await loginAsE2eUser(page)
            await page.goto("/clientes")

            await expect(
                page.getByRole("link", { name: E2E_BASELINE_CLIENT.name, exact: true })
            ).toBeVisible()
            await expect(
                page.getByRole("link", { name: fixture.clientName, exact: true })
            ).toBeHidden()

            const names = await listClientNames(page)
            expect(names).toContain(E2E_BASELINE_CLIENT.name)
            expect(names).not.toContain(fixture.clientName)

            // Pedir por id un registro de otro workspace tampoco lo expone.
            const detail = await page.request.get(`/api/clientes/${fixture.clientId}`)
            expect(detail.status()).toBe(404)

            await page.goto(`/clientes/${fixture.clientId}`)
            await expect(
                page.getByRole("heading", { name: "Registro no encontrado", exact: true })
            ).toBeVisible()
            await expect(page.getByText(fixture.clientName, { exact: true })).toBeHidden()
        } finally {
            if (fixture) await cleanupOtherWorkspace(prisma, fixture)
            await prisma.$disconnect()
        }
    })

    test("cambia de workspace desde el sidebar y refresca los datos", async ({ page }) => {
        const prisma = connect()
        const suffix = `${Date.now()}-${Math.random().toString(16).slice(2, 6)}`
        let fixture: OtherWorkspaceFixture | null = null

        try {
            fixture = await seedOtherWorkspace(prisma, suffix)
            const { workspaceId, primaryWorkspaceId, clientName } = fixture

            await loginAsE2eUser(page)
            await page.goto("/clientes")

            await expect(
                page.getByRole("link", { name: E2E_BASELINE_CLIENT.name, exact: true })
            ).toBeVisible()

            const selector = page.getByLabel("Workspace activo")
            await expect(selector).toBeVisible()
            await expect(selector).toBeEnabled()
            await expect(selector.locator("option")).toHaveCount(2)

            await selector.selectOption(workspaceId)

            await expect(
                page.getByRole("link", { name: clientName, exact: true })
            ).toBeVisible()
            await expect(
                page.getByRole("link", { name: E2E_BASELINE_CLIENT.name, exact: true })
            ).toBeHidden()

            const names = await listClientNames(page)
            expect(names).toContain(clientName)
            expect(names).not.toContain(E2E_BASELINE_CLIENT.name)

            // El workspace activo sobrevive a una recarga (viaja en el JWT).
            await page.reload()
            await expect(
                page.getByRole("link", { name: clientName, exact: true })
            ).toBeVisible()

            await page.getByLabel("Workspace activo").selectOption(primaryWorkspaceId)
            await expect(
                page.getByRole("link", { name: E2E_BASELINE_CLIENT.name, exact: true })
            ).toBeVisible()
            await expect(
                page.getByRole("link", { name: clientName, exact: true })
            ).toBeHidden()
        } finally {
            if (fixture) await cleanupOtherWorkspace(prisma, fixture)
            await prisma.$disconnect()
        }
    })
})