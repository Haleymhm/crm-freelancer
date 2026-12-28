import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({
    emailSendCreate: vi.fn(),
    emailSendUpdate: vi.fn(),
    emailSendFindUnique: vi.fn(),
    configFindUnique: vi.fn(),
    configUpdateMany: vi.fn(),
    sendEmailWithResult: vi.fn(),
}))

vi.mock("@/lib/prisma", () => ({
    prisma: {
        emailSend: {
            create: mocks.emailSendCreate,
            update: mocks.emailSendUpdate,
            findUnique: mocks.emailSendFindUnique,
        },
        workspaceEmailConfig: {
            findUnique: mocks.configFindUnique,
            updateMany: mocks.configUpdateMany,
        },
    },
}))

vi.mock("@/lib/email/core", () => ({
    sendEmailWithResult: mocks.sendEmailWithResult,
}))

import { encryptSecret } from "@/lib/email/encryption"
import { applyEmailDeliveryEvent, sendTrackedEmail } from "@/lib/email/tracking"
import { EmailDeliveryError } from "@/lib/email/types"

const KEY = Buffer.alloc(32, 21).toString("base64")
const ORIGINAL_ENV = { ...process.env }
const ENV_KEYS = [
    "NODE_ENV",
    "E2E",
    "EMAIL_TRANSPORT",
    "EMAIL_FROM",
    "EMAIL_FROM_NAME",
    "RESEND_API_KEY",
    "EMAIL_CONFIG_ENCRYPTION_KEY",
]

function workspaceRecord(overrides: Record<string, unknown> = {}) {
    return {
        id: "cfg-1",
        workspaceId: "ws-1",
        provider: "RESEND",
        fromEmail: "facturacion@estudio.cl",
        fromName: "Estudio Uno",
        replyTo: "respuestas@estudio.cl",
        resendApiKeyEncrypted: encryptSecret("re_ws_key"),
        resendWebhookSecretEncrypted: null,
        smtpHost: null,
        smtpPort: null,
        smtpSecure: true,
        smtpUser: null,
        smtpPasswordEncrypted: null,
        enabled: true,
        lastVerifiedAt: null,
        lastError: null,
        lastErrorAt: null,
        createdById: "user-1",
        updatedById: "user-1",
        createdAt: new Date("2026-12-01T00:00:00.000Z"),
        updatedAt: new Date("2026-12-01T00:00:00.000Z"),
        workspace: { name: "Estudio Uno" },
        ...overrides,
    }
}

beforeEach(() => {
    for (const key of ENV_KEYS) delete process.env[key]
    Reflect.set(process.env, "NODE_ENV", "test")
    process.env.EMAIL_CONFIG_ENCRYPTION_KEY = KEY
    process.env.EMAIL_TRANSPORT = "resend"
    process.env.RESEND_API_KEY = "re_platform"
    process.env.EMAIL_FROM = "Plataforma <hola@plataforma.cl>"

    mocks.emailSendCreate.mockReset().mockResolvedValue({ id: "send-1" })
    mocks.emailSendUpdate.mockReset().mockResolvedValue({})
    mocks.emailSendFindUnique.mockReset()
    mocks.configFindUnique.mockReset().mockResolvedValue(null)
    mocks.configUpdateMany.mockReset().mockResolvedValue({ count: 1 })
    mocks.sendEmailWithResult.mockReset()
})

afterEach(() => {
    for (const key of ENV_KEYS) {
        if (ORIGINAL_ENV[key] === undefined) delete process.env[key]
        else process.env[key] = ORIGINAL_ENV[key]
    }
    vi.restoreAllMocks()
})

describe("sendTrackedEmail con configuración de workspace", () => {
    it("envía con la configuración del workspace y guarda la trazabilidad", async () => {
        mocks.configFindUnique.mockResolvedValue(workspaceRecord())
        mocks.sendEmailWithResult.mockResolvedValue({
            messageId: "re_ws_1",
            provider: "resend",
        })

        const result = await sendTrackedEmail({
            userId: "user-1",
            workspaceId: "ws-1",
            kind: "quote",
            to: "cliente@ejemplo.cl",
            subject: "Cotización",
            text: "Hola",
            html: "<p>Hola</p>",
            replyTo: "usuario@estudio.cl",
        })

        expect(result).toEqual({
            messageId: "re_ws_1",
            provider: "resend",
            emailSendId: "send-1",
        })
        expect(mocks.sendEmailWithResult).toHaveBeenCalledTimes(1)
        const [input, settings] = mocks.sendEmailWithResult.mock.calls[0]
        expect(input).toMatchObject({
            to: "cliente@ejemplo.cl",
            subject: "Cotización",
            replyTo: "respuestas@estudio.cl",
        })
        expect(settings).toMatchObject({
            source: "WORKSPACE",
            configId: "cfg-1",
            transport: "resend",
            from: "Estudio Uno <facturacion@estudio.cl>",
            fromEmail: "facturacion@estudio.cl",
            apiKey: "re_ws_key",
        })
        expect(mocks.emailSendCreate).toHaveBeenCalledWith({
            data: expect.objectContaining({
                configSource: "WORKSPACE",
                emailConfigId: "cfg-1",
                fromEmail: "facturacion@estudio.cl",
                status: "PENDING",
            }),
            select: { id: true },
        })
        expect(mocks.emailSendUpdate).toHaveBeenCalledWith({
            where: { id: "send-1" },
            data: expect.objectContaining({
                status: "SENT",
                provider: "resend",
                providerMessageId: "re_ws_1",
                configSource: "WORKSPACE",
                emailConfigId: "cfg-1",
                fromEmail: "facturacion@estudio.cl",
            }),
        })
    })

    it("conserva el replyTo del usuario si el workspace no define uno", async () => {
        mocks.configFindUnique.mockResolvedValue(workspaceRecord({ replyTo: null }))
        mocks.sendEmailWithResult.mockResolvedValue({
            messageId: "re_ws_2",
            provider: "resend",
        })

        await sendTrackedEmail({
            userId: "user-1",
            workspaceId: "ws-1",
            kind: "invoice",
            to: "cliente@ejemplo.cl",
            subject: "Factura",
            text: "Hola",
            html: "<p>Hola</p>",
            replyTo: "usuario@estudio.cl",
        })

        const [input] = mocks.sendEmailWithResult.mock.calls[0]
        expect(input.replyTo).toBe("usuario@estudio.cl")
    })

    it("registra FAILED y el último error del workspace sin fallback a plataforma", async () => {
        mocks.configFindUnique.mockResolvedValue(workspaceRecord())
        mocks.sendEmailWithResult.mockRejectedValue(
            new EmailDeliveryError("Credenciales de Resend inválidas o dominio no verificado.")
        )

        await expect(
            sendTrackedEmail({
                userId: "user-1",
                workspaceId: "ws-1",
                kind: "manual",
                emailSendId: "quota-row",
                to: "cliente@ejemplo.cl",
                subject: "Hola",
                text: "Hola",
                html: "<p>Hola</p>",
            })
        ).rejects.toBeInstanceOf(EmailDeliveryError)

        expect(mocks.sendEmailWithResult).toHaveBeenCalledTimes(1)
        expect(mocks.sendEmailWithResult.mock.calls[0][1]).toMatchObject({
            source: "WORKSPACE",
        })
        expect(mocks.emailSendUpdate).toHaveBeenLastCalledWith({
            where: { id: "quota-row" },
            data: expect.objectContaining({
                status: "FAILED",
                provider: "resend",
                error: "Credenciales de Resend inválidas o dominio no verificado.",
                configSource: "WORKSPACE",
                emailConfigId: "cfg-1",
                fromEmail: "facturacion@estudio.cl",
            }),
        })
        expect(mocks.configUpdateMany).toHaveBeenCalledWith({
            where: { id: "cfg-1" },
            data: expect.objectContaining({
                lastError: "Credenciales de Resend inválidas o dominio no verificado.",
                lastErrorAt: expect.any(Date),
            }),
        })
    })

    it("si la configuración del workspace está rota no envía ni cae a plataforma", async () => {
        mocks.configFindUnique.mockResolvedValue(
            workspaceRecord({ resendApiKeyEncrypted: null })
        )

        await expect(
            sendTrackedEmail({
                userId: "user-1",
                workspaceId: "ws-1",
                kind: "quote",
                emailSendId: "quota-row",
                to: "cliente@ejemplo.cl",
                subject: "Cotización",
                text: "Hola",
                html: "<p>Hola</p>",
            })
        ).rejects.toThrow("Falta configurar la API key de Resend del workspace.")

        expect(mocks.sendEmailWithResult).not.toHaveBeenCalled()
        expect(mocks.emailSendUpdate).toHaveBeenCalledWith({
            where: { id: "quota-row" },
            data: expect.objectContaining({
                status: "FAILED",
                error: "Falta configurar la API key de Resend del workspace.",
                configSource: "WORKSPACE",
                emailConfigId: "cfg-1",
            }),
        })
        expect(mocks.configUpdateMany).toHaveBeenCalled()
    })

    it("los correos de autenticación ignoran la configuración del workspace", async () => {
        process.env.EMAIL_TRANSPORT = "mock"
        mocks.configFindUnique.mockResolvedValue(workspaceRecord())
        mocks.sendEmailWithResult.mockResolvedValue({
            messageId: "mock-1",
            provider: "mock",
        })

        await sendTrackedEmail({
            userId: "user-1",
            workspaceId: "ws-1",
            kind: "auth_password_reset",
            to: "usuario@estudio.cl",
            subject: "Reset",
            text: "Hola",
            html: "<p>Hola</p>",
        })

        expect(mocks.configFindUnique).not.toHaveBeenCalled()
        expect(mocks.sendEmailWithResult.mock.calls[0][1]).toMatchObject({
            source: "PLATFORM",
            configId: null,
            transport: "mock",
        })
        expect(mocks.emailSendCreate).toHaveBeenCalledWith({
            data: expect.objectContaining({
                kind: "auth_password_reset",
                configSource: "PLATFORM",
                emailConfigId: null,
            }),
            select: { id: true },
        })
    })
})

describe("applyEmailDeliveryEvent con filtros de tenant", () => {
    const baseRow = {
        id: "send-1",
        status: "SENT",
        configSource: "WORKSPACE",
        emailConfigId: "cfg-1",
        workspaceId: "ws-1",
    }

    it("rechaza eventos de plataforma o de otra configuración/workspace", async () => {
        mocks.emailSendFindUnique.mockResolvedValue(baseRow)

        for (const filter of [
            { configSource: "PLATFORM" as const },
            { configSource: "WORKSPACE" as const, emailConfigId: "cfg-otra" },
            { configSource: "WORKSPACE" as const, workspaceId: "ws-otro" },
        ]) {
            await expect(
                applyEmailDeliveryEvent({
                    providerMessageId: "re_ws_1",
                    eventType: "email.delivered",
                    occurredAt: new Date(),
                    ...filter,
                })
            ).resolves.toEqual({ matched: false })
        }
        expect(mocks.emailSendUpdate).not.toHaveBeenCalled()
    })

    it("actualiza cuando el evento pertenece a la configuración y workspace", async () => {
        mocks.emailSendFindUnique.mockResolvedValue(baseRow)
        const occurredAt = new Date("2026-12-28T12:00:00.000Z")
        await expect(
            applyEmailDeliveryEvent({
                providerMessageId: "re_ws_1",
                eventType: "email.delivered",
                occurredAt,
                configSource: "WORKSPACE",
                emailConfigId: "cfg-1",
                workspaceId: "ws-1",
            })
        ).resolves.toEqual({ matched: true, status: "DELIVERED" })
        expect(mocks.emailSendUpdate).toHaveBeenCalledWith({
            where: { id: "send-1" },
            data: expect.objectContaining({
                status: "DELIVERED",
                deliveredAt: occurredAt,
                lastEventType: "email.delivered",
            }),
        })
    })
})
