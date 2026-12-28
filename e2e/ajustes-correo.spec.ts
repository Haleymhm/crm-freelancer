import { expect, test } from "@playwright/test"
import { PrismaClient } from "@prisma/client"
import { createQuote, loginAsE2eUser, loginAsEmailMember } from "./helpers"
import {
    E2E_BASELINE_CLIENT,
    E2E_EMAIL_MEMBER,
    E2E_TEST_USER,
} from "./test-data"

test.describe.configure({ mode: "serial" })

const WORKSPACE_FROM = "facturacion@estudio-e2e.cl"
const WORKSPACE_FROM_NAME = "Estudio E2E"
const WORKSPACE_REPLY_TO = "respuestas@estudio-e2e.cl"
const WORKSPACE_SECRET = "E2E-Gmail-App-Pass-2026!"
const PLATFORM_FROM = "hola@plataforma.cl"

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

async function ownerContext(prisma: PrismaClient): Promise<{
    userId: string
    workspaceId: string
}> {
    const user = await prisma.user.findUniqueOrThrow({
        where: { email: E2E_TEST_USER.email },
        select: {
            id: true,
            memberships: {
                where: { role: "OWNER" },
                orderBy: { createdAt: "asc" },
                select: { workspaceId: true },
            },
        },
    })
    const workspaceId = user.memberships[0]?.workspaceId
    if (!workspaceId) {
        throw new Error("El usuario E2E no tiene workspace propio.")
    }
    return { userId: user.id, workspaceId }
}

test.describe("Correo del workspace", () => {
    let prisma: PrismaClient
    let workspaceId = ""
    let ownerUserId = ""
    let configId = ""

    test.beforeAll(async () => {
        prisma = connect()
        const context = await ownerContext(prisma)
        workspaceId = context.workspaceId
        ownerUserId = context.userId
        await prisma.workspaceEmailConfig.deleteMany({ where: { workspaceId } })
    })

    test.afterAll(async () => {
        if (workspaceId) {
            await prisma.workspaceEmailConfig.deleteMany({ where: { workspaceId } })
        }
        await prisma.$disconnect()
    })

    test("OWNER configura Gmail en la UI, guarda y envía una prueba", async ({
        page,
    }) => {
        await loginAsE2eUser(page)
        await page.goto("/ajustes/correo")

        await expect(
            page.getByRole("heading", { name: "Correo del workspace", exact: true })
        ).toBeVisible()
        await expect(
            page.getByRole("link", { name: "Correo del workspace", exact: true })
        ).toBeVisible()
        await expect(page.getByText("Correo de la plataforma", { exact: true }).first()).toBeVisible()

        await page.getByRole("radio", { name: /Gmail \(SMTP\)/ }).check()
        await page.getByLabel("Correo remitente *", { exact: true }).fill(WORKSPACE_FROM)
        await page.getByLabel("Nombre visible", { exact: true }).fill(WORKSPACE_FROM_NAME)
        await page.getByLabel("Responder a (opcional)", { exact: true }).fill(WORKSPACE_REPLY_TO)
        await page
            .getByLabel("Contraseña de aplicación *", { exact: true })
            .fill(WORKSPACE_SECRET)

        const [saveResponse] = await Promise.all([
            page.waitForResponse(
                (candidate) =>
                    candidate.url().endsWith("/api/ajustes/correo") &&
                    candidate.request().method() === "PUT"
            ),
            page.getByRole("button", { name: "Guardar configuración", exact: true }).click(),
        ])
        expect(saveResponse.status()).toBe(200)

        await expect(
            page.getByText("Correo propio del workspace", { exact: true })
        ).toBeVisible()
        await expect(
            page.getByText(`Proveedor: Gmail por SMTP. Remitente: ${WORKSPACE_FROM_NAME} <${WORKSPACE_FROM}> · Responder a: ${WORKSPACE_REPLY_TO}`, {
                exact: true,
            })
        ).toBeVisible()
        await expect(
            page.getByLabel("Contraseña de aplicación *", { exact: true })
        ).toHaveValue("")

        // El secreto nunca aparece en la UI ni en la respuesta de la API.
        expect(await page.content()).not.toContain(WORKSPACE_SECRET)
        expect(await page.content()).not.toContain("v1:")

        const apiResponse = await page.request.get("/api/ajustes/correo")
        expect(apiResponse.status()).toBe(200)
        const apiText = await apiResponse.text()
        expect(apiText).not.toContain(WORKSPACE_SECRET)
        expect(apiText).not.toContain("v1:")
        const apiView = JSON.parse(apiText) as {
            source: string
            platformConfigured: boolean
            encryptionConfigured: boolean
            config: {
                id: string
                provider: string
                fromEmail: string
                fromName: string | null
                replyTo: string | null
                hasSmtpPassword: boolean
                hasResendApiKey: boolean
                webhookUrl: string | null
            }
        }
        expect(apiView.source).toBe("WORKSPACE")
        expect(apiView.platformConfigured).toBe(true)
        expect(apiView.encryptionConfigured).toBe(true)
        expect(apiView.config).toMatchObject({
            provider: "GMAIL_SMTP",
            fromEmail: WORKSPACE_FROM,
            fromName: WORKSPACE_FROM_NAME,
            replyTo: WORKSPACE_REPLY_TO,
            hasSmtpPassword: true,
            hasResendApiKey: false,
            webhookUrl: null,
        })
        configId = apiView.config.id

        // En la base de datos el secreto queda cifrado con sobre v1.
        const stored = await prisma.workspaceEmailConfig.findUniqueOrThrow({
            where: { workspaceId },
        })
        expect(stored.id).toBe(configId)
        expect(stored.enabled).toBe(true)
        expect(stored.smtpHost).toBe("smtp.gmail.com")
        expect(stored.smtpPort).toBe(465)
        expect(stored.smtpSecure).toBe(true)
        expect(stored.smtpUser).toBe(WORKSPACE_FROM)
        expect(stored.smtpPasswordEncrypted).toMatch(
            /^v1:[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+$/
        )
        expect(stored.smtpPasswordEncrypted).not.toContain(WORKSPACE_SECRET)

        const auditRows = await prisma.workspaceAuditLog.findMany({
            where: {
                workspaceId,
                action: { in: ["EMAIL_CONFIG_UPDATED", "EMAIL_CONFIG_TESTED"] },
            },
        })
        expect(auditRows.some((row) => row.action === "EMAIL_CONFIG_UPDATED")).toBe(true)
        for (const row of auditRows) {
            expect(JSON.stringify(row)).not.toContain(WORKSPACE_SECRET)
        }

        const [testResponse] = await Promise.all([
            page.waitForResponse(
                (candidate) =>
                    candidate.url().endsWith("/api/ajustes/correo/test") &&
                    candidate.request().method() === "POST"
            ),
            page.getByRole("button", { name: "Enviar prueba", exact: true }).click(),
        ])
        expect(testResponse.status()).toBe(200)
        const testBody = (await testResponse.json()) as { ok: boolean; messageId: string }
        expect(testBody.ok).toBe(true)
        expect(testBody.messageId).toMatch(/^e2e-/)

        await expect(
            page.getByText(`Correo de prueba enviado a ${E2E_TEST_USER.email}.`, {
                exact: true,
            })
        ).toBeVisible()
        await expect(page.getByText(/Verificado el/)).toBeVisible()

        const send = await prisma.emailSend.findUniqueOrThrow({
            where: { providerMessageId: testBody.messageId },
        })
        expect(send.kind).toBe("test")
        expect(send.status).toBe("SENT")
        expect(send.provider).toBe("mock")
        expect(send.workspaceId).toBe(workspaceId)
        expect(send.userId).toBe(ownerUserId)
        expect(send.configSource).toBe("WORKSPACE")
        expect(send.emailConfigId).toBe(configId)
        expect(send.fromEmail).toBe(WORKSPACE_FROM)

        const verified = await prisma.workspaceEmailConfig.findUniqueOrThrow({
            where: { workspaceId },
        })
        expect(verified.lastVerifiedAt).not.toBeNull()
        expect(verified.lastError).toBeNull()
    })

    test("MEMBER no ve la pantalla ni puede llamar a la API", async ({ page }) => {
        await loginAsEmailMember(page)

        await expect(
            page.getByRole("link", { name: "Correo del workspace", exact: true })
        ).toHaveCount(0)

        await page.goto("/ajustes/correo")
        await expect(page).toHaveURL(/\/$/)
        await expect(
            page.getByRole("heading", { name: "Dashboard", exact: true })
        ).toBeVisible()

        const getResponse = await page.request.get("/api/ajustes/correo")
        expect(getResponse.status()).toBe(403)

        const putResponse = await page.request.put("/api/ajustes/correo", {
            headers: sameOriginHeaders(),
            data: {
                provider: "GMAIL_SMTP",
                fromEmail: E2E_EMAIL_MEMBER.email,
                appPassword: "Intento-Miembro-2026!",
            },
        })
        expect(putResponse.status()).toBe(403)

        const deleteResponse = await page.request.delete("/api/ajustes/correo", {
            headers: sameOriginHeaders(),
        })
        expect(deleteResponse.status()).toBe(403)

        const testResponse = await page.request.post("/api/ajustes/correo/test", {
            headers: sameOriginHeaders(),
        })
        expect(testResponse.status()).toBe(403)

        // La configuración del OWNER permanece intacta.
        const stored = await prisma.workspaceEmailConfig.findUnique({
            where: { workspaceId },
        })
        expect(stored?.id).toBe(configId)
        expect(stored?.fromEmail).toBe(WORKSPACE_FROM)
    })

    test("una cotización usa el remitente del workspace", async ({ page }) => {
        await loginAsE2eUser(page)
        await page.goto("/cotizaciones")

        const description = `Servicio correo E2E ${Date.now()}`
        const quoteNumber = await createQuote(page, {
            description,
            quantity: 1,
            unitPrice: 100,
        })

        const row = page.getByRole("row", { name: new RegExp(quoteNumber) })
        await row.click()
        const detail = page.getByRole("dialog", { name: quoteNumber, exact: true })
        await detail
            .getByRole("button", { name: "Enviar por correo", exact: true })
            .click()

        const composer = page.getByRole("dialog", { name: "Enviar cotización" })
        await expect(composer).toBeVisible()
        await expect(composer.getByLabel("Destinatario", { exact: true })).toHaveValue("")
        await expect(composer.getByLabel("Asunto", { exact: true })).toHaveValue(
            `Cotización ${quoteNumber} — Proyecto Base E2E`
        )

        const [sendResponse] = await Promise.all([
            page.waitForResponse(
                (candidate) =>
                    candidate.url().includes("/api/cotizaciones/") &&
                    candidate.url().endsWith("/enviar") &&
                    candidate.request().method() === "POST"
            ),
            composer.getByRole("button", { name: "Enviar cotización", exact: true }).click(),
        ])
        expect(sendResponse.status()).toBe(200)
        const sendBody = (await sendResponse.json()) as { messageId: string }
        expect(sendBody.messageId).toMatch(/^e2e-/)

        const emailSend = await prisma.emailSend.findUniqueOrThrow({
            where: { providerMessageId: sendBody.messageId },
        })
        expect(emailSend.kind).toBe("quote")
        expect(emailSend.status).toBe("SENT")
        expect(emailSend.provider).toBe("mock")
        expect(emailSend.recipient).toBe(E2E_BASELINE_CLIENT.email)
        expect(emailSend.workspaceId).toBe(workspaceId)
        expect(emailSend.configSource).toBe("WORKSPACE")
        expect(emailSend.emailConfigId).toBe(configId)
        expect(emailSend.fromEmail).toBe(WORKSPACE_FROM)
        expect(emailSend.fromEmail).not.toBe(PLATFORM_FROM)
    })

    test("los correos de autenticación siguen usando la plataforma", async ({
        page,
    }) => {
        const activeConfig = await prisma.workspaceEmailConfig.findUniqueOrThrow({
            where: { workspaceId },
        })
        expect(activeConfig.enabled).toBe(true)

        const startedAt = new Date()
        const response = await page.request.post("/api/auth/solicitar-reset", {
            headers: sameOriginHeaders(),
            data: { email: E2E_TEST_USER.email },
        })
        expect(response.status()).toBe(200)

        await expect
            .poll(async () =>
                prisma.emailSend.count({
                    where: {
                        kind: "auth_password_reset",
                        recipient: E2E_TEST_USER.email,
                        status: "SENT",
                        configSource: "PLATFORM",
                        emailConfigId: null,
                        createdAt: { gte: startedAt },
                    },
                })
            )
            .toBeGreaterThanOrEqual(1)

        const authSend = await prisma.emailSend.findFirstOrThrow({
            where: {
                kind: "auth_password_reset",
                recipient: E2E_TEST_USER.email,
                createdAt: { gte: startedAt },
            },
            orderBy: { createdAt: "desc" },
        })
        expect(authSend.status).toBe("SENT")
        expect(authSend.provider).toBe("mock")
        expect(authSend.workspaceId).toBeNull()
        expect(authSend.configSource).toBe("PLATFORM")
        expect(authSend.emailConfigId).toBeNull()
        expect(authSend.fromEmail).toBe(PLATFORM_FROM)
    })

    test("volver al correo de la plataforma restaura el origen de los envíos", async ({
        page,
    }) => {
        await loginAsE2eUser(page)
        await page.goto("/ajustes/correo")

        await page
            .getByRole("radio", { name: /Usar correo de la plataforma/ })
            .check()
        const deleteButton = page.getByRole("button", {
            name: "Volver al correo de la plataforma",
            exact: true,
        })
        await expect(deleteButton).toBeVisible()
        await deleteButton.click()

        const confirm = page.getByRole("alertdialog")
        const [deleteResponse] = await Promise.all([
            page.waitForResponse(
                (candidate) =>
                    candidate.url().endsWith("/api/ajustes/correo") &&
                    candidate.request().method() === "DELETE"
            ),
            confirm
                .getByRole("button", { name: "Volver a plataforma", exact: true })
                .click(),
        ])
        expect(deleteResponse.status()).toBe(200)

        await expect(
            page.getByText(
                "Todavía no hay una configuración propia guardada para este workspace.",
                { exact: true }
            )
        ).toBeVisible()

        const apiResponse = await page.request.get("/api/ajustes/correo")
        expect(apiResponse.status()).toBe(200)
        const view = (await apiResponse.json()) as {
            source: string
            config: unknown
        }
        expect(view.source).toBe("PLATFORM")
        expect(view.config).toBeNull()

        expect(
            await prisma.workspaceEmailConfig.findUnique({ where: { workspaceId } })
        ).toBeNull()

        const testResponse = await page.request.post("/api/email/test", {
            headers: sameOriginHeaders(),
        })
        expect(testResponse.status()).toBe(200)
        const testBody = (await testResponse.json()) as { messageId: string }
        expect(testBody.messageId).toMatch(/^e2e-/)

        const platformSend = await prisma.emailSend.findUniqueOrThrow({
            where: { providerMessageId: testBody.messageId },
        })
        expect(platformSend.kind).toBe("test")
        expect(platformSend.status).toBe("SENT")
        expect(platformSend.workspaceId).toBe(workspaceId)
        expect(platformSend.configSource).toBe("PLATFORM")
        expect(platformSend.emailConfigId).toBeNull()
        expect(platformSend.fromEmail).toBe(PLATFORM_FROM)
    })
})
