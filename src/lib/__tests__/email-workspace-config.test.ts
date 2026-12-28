import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({
    findUnique: vi.fn(),
    upsert: vi.fn(),
    updateMany: vi.fn(),
    deleteMany: vi.fn(),
}))

vi.mock("@/lib/prisma", () => ({
    prisma: {
        workspaceEmailConfig: {
            findUnique: mocks.findUnique,
            upsert: mocks.upsert,
            updateMany: mocks.updateMany,
            deleteMany: mocks.deleteMany,
        },
    },
}))

import {
    EmailConfigEncryptionError,
    EmailConfigurationError,
    decryptSecret,
    encryptSecret,
} from "@/lib/email"
import {
    getActiveWorkspaceEmailConfigId,
    getBusinessEmailAccess,
    getWorkspaceEmailConfigView,
    hasActiveWorkspaceEmailConfig,
    markWorkspaceEmailConfigError,
    markWorkspaceEmailConfigVerified,
    removeWorkspaceEmailConfig,
    resolveEmailSettingsForSend,
    upsertWorkspaceEmailConfig,
    WorkspaceEmailConfigValidationError,
} from "@/lib/email/workspace-config"

const KEY = Buffer.alloc(32, 11).toString("base64")
const ORIGINAL_ENV = { ...process.env }
const ENV_KEYS = [
    "NODE_ENV",
    "E2E",
    "EMAIL_TRANSPORT",
    "EMAIL_FROM",
    "EMAIL_FROM_NAME",
    "RESEND_API_KEY",
    "EMAIL_ALLOWED_USERS",
    "EMAIL_CONFIG_ENCRYPTION_KEY",
    "APP_URL",
    "GMAIL_USER",
    "GMAIL_APP_PASSWORD",
    "SMTP_HOST",
    "SMTP_PORT",
    "SMTP_USER",
    "SMTP_PASSWORD",
    "SMTP_SECURE",
]

interface StoredConfig {
    id: string
    workspaceId: string
    provider: "RESEND" | "GMAIL_SMTP" | "SMTP"
    fromEmail: string
    fromName: string | null
    replyTo: string | null
    resendApiKeyEncrypted: string | null
    resendWebhookSecretEncrypted: string | null
    smtpHost: string | null
    smtpPort: number | null
    smtpSecure: boolean
    smtpUser: string | null
    smtpPasswordEncrypted: string | null
    enabled: boolean
    lastVerifiedAt: Date | null
    lastError: string | null
    lastErrorAt: Date | null
    createdById: string
    updatedById: string
    createdAt: Date
    updatedAt: Date
}

let stored: StoredConfig | null = null
let workspaceName = "Estudio Uno"

function baseRecord(overrides: Partial<StoredConfig> = {}): StoredConfig {
    return {
        id: "cfg-1",
        workspaceId: "ws-1",
        provider: "RESEND",
        fromEmail: "facturacion@estudio.cl",
        fromName: "Estudio Uno",
        replyTo: "respuestas@estudio.cl",
        resendApiKeyEncrypted: encryptSecret("re_ws_key"),
        resendWebhookSecretEncrypted: encryptSecret("whsec_c2VjcmV0bw=="),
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
        ...overrides,
    }
}

function setPlatformEnv() {
    process.env.EMAIL_TRANSPORT = "resend"
    process.env.RESEND_API_KEY = "re_platform"
    process.env.EMAIL_FROM = "CRM Freelancer <hola@plataforma.cl>"
}

beforeEach(() => {
    for (const key of ENV_KEYS) delete process.env[key]
    Reflect.set(process.env, "NODE_ENV", "test")
    process.env.EMAIL_CONFIG_ENCRYPTION_KEY = KEY
    process.env.APP_URL = "https://crm.ejemplo.cl"
    setPlatformEnv()

    stored = null
    workspaceName = "Estudio Uno"
    mocks.findUnique.mockReset().mockImplementation(async ({ where }: { where: Record<string, string> }) => {
        if (!stored) return null
        if (where.workspaceId && stored.workspaceId !== where.workspaceId) return null
        if (where.id && stored.id !== where.id) return null
        return { ...stored, workspace: { name: workspaceName } }
    })
    mocks.upsert.mockReset().mockImplementation(async ({ create, update }: { create: Partial<StoredConfig>; update: Partial<StoredConfig> }) => {
        if (stored) {
            stored = { ...stored, ...update }
            return stored
        }
        stored = {
            ...baseRecord(),
            ...create,
            id: "cfg-1",
            workspaceId: create.workspaceId ?? "ws-1",
        } as StoredConfig
        return stored
    })
    mocks.updateMany.mockReset().mockResolvedValue({ count: 1 })
    mocks.deleteMany.mockReset().mockImplementation(async () => {
        const existed = Boolean(stored)
        stored = null
        return { count: existed ? 1 : 0 }
    })
})

afterEach(() => {
    for (const key of ENV_KEYS) {
        if (ORIGINAL_ENV[key] === undefined) delete process.env[key]
        else process.env[key] = ORIGINAL_ENV[key]
    }
    vi.restoreAllMocks()
})

describe("resolución de configuración de correo", () => {
    it("los correos de autenticación siempre usan la plataforma aunque el workspace tenga configuración", async () => {
        stored = baseRecord()
        for (const kind of ["auth_verification", "auth_password_reset", "auth_welcome"]) {
            const settings = await resolveEmailSettingsForSend({
                workspaceId: "ws-1",
                kind,
            })
            expect(settings.source).toBe("PLATFORM")
            expect(settings.configId).toBeNull()
            expect(settings.from).toBe("CRM Freelancer <hola@plataforma.cl>")
        }
        expect(mocks.findUnique).not.toHaveBeenCalled()
    })

    it("un correo de negocio sin configuración del workspace usa la plataforma", async () => {
        const settings = await resolveEmailSettingsForSend({
            workspaceId: "ws-1",
            kind: "quote",
        })
        expect(settings).toMatchObject({
            source: "PLATFORM",
            configId: null,
            transport: "resend",
            from: "CRM Freelancer <hola@plataforma.cl>",
            fromEmail: "hola@plataforma.cl",
        })
    })

    it("una configuración deshabilitada o eliminada vuelve a la plataforma", async () => {
        stored = baseRecord({ enabled: false })
        const settings = await resolveEmailSettingsForSend({
            workspaceId: "ws-1",
            kind: "invoice",
        })
        expect(settings.source).toBe("PLATFORM")
        expect(await hasActiveWorkspaceEmailConfig("ws-1")).toBe(false)
        expect(await getActiveWorkspaceEmailConfigId("ws-1")).toBeNull()
    })

    it("usa la configuración activa del workspace con remitente, replyTo y secreto descifrado", async () => {
        stored = baseRecord()
        const settings = await resolveEmailSettingsForSend({
            workspaceId: "ws-1",
            kind: "quote",
        })
        expect(settings).toEqual({
            source: "WORKSPACE",
            configId: "cfg-1",
            transport: "resend",
            from: "Estudio Uno <facturacion@estudio.cl>",
            fromEmail: "facturacion@estudio.cl",
            replyTo: "respuestas@estudio.cl",
            apiKey: "re_ws_key",
        })
        expect(await hasActiveWorkspaceEmailConfig("ws-1")).toBe(true)
        expect(await getActiveWorkspaceEmailConfigId("ws-1")).toBe("cfg-1")
    })

    it("si no hay fromName en el workspace usa el nombre del workspace como remitente", async () => {
        workspaceName = "Agencia Dos"
        stored = baseRecord({ fromName: null, replyTo: null })
        const settings = await resolveEmailSettingsForSend({
            workspaceId: "ws-1",
            kind: "manual",
        })
        expect(settings.from).toBe("Agencia Dos <facturacion@estudio.cl>")
        expect(settings.fromEmail).toBe("facturacion@estudio.cl")
        expect(settings.replyTo).toBeUndefined()
    })

    it("mapea Gmail a smtp.gmail.com:465 con TLS y usuario igual al remitente", async () => {
        stored = baseRecord({
            provider: "GMAIL_SMTP",
            resendApiKeyEncrypted: null,
            resendWebhookSecretEncrypted: null,
            smtpHost: "smtp.gmail.com",
            smtpPort: 465,
            smtpSecure: true,
            smtpUser: "facturacion@estudio.cl",
            smtpPasswordEncrypted: encryptSecret("abcdefghijklmnop"),
        })
        const settings = await resolveEmailSettingsForSend({
            workspaceId: "ws-1",
            kind: "invoice",
        })
        expect(settings).toMatchObject({
            source: "WORKSPACE",
            configId: "cfg-1",
            transport: "smtp",
            enforcePublicHost: true,
            smtp: {
                host: "smtp.gmail.com",
                port: 465,
                secure: true,
                user: "facturacion@estudio.cl",
                pass: "abcdefghijklmnop",
            },
        })
    })

    it("mapea SMTP genérico con usuario y contraseña opcionales", async () => {
        stored = baseRecord({
            provider: "SMTP",
            resendApiKeyEncrypted: null,
            resendWebhookSecretEncrypted: null,
            smtpHost: "8.8.8.8",
            smtpPort: 587,
            smtpSecure: false,
            smtpUser: "correo@estudio.cl",
            smtpPasswordEncrypted: encryptSecret("smtp-pass"),
        })
        const settings = await resolveEmailSettingsForSend({
            workspaceId: "ws-1",
            kind: "manual",
        })
        expect(settings).toMatchObject({
            transport: "smtp",
            enforcePublicHost: true,
            smtp: {
                host: "8.8.8.8",
                port: 587,
                secure: false,
                user: "correo@estudio.cl",
                pass: "smtp-pass",
            },
        })

        stored = baseRecord({
            provider: "SMTP",
            resendApiKeyEncrypted: null,
            resendWebhookSecretEncrypted: null,
            smtpHost: "8.8.8.8",
            smtpPort: 25,
            smtpSecure: false,
            smtpUser: null,
            smtpPasswordEncrypted: null,
        })
        const noAuth = await resolveEmailSettingsForSend({
            workspaceId: "ws-1",
            kind: "manual",
        })
        expect(noAuth).toMatchObject({
            transport: "smtp",
            smtp: { host: "8.8.8.8", port: 25, secure: false },
        })
        if (noAuth.transport === "smtp") {
            expect(noAuth.smtp.user).toBeUndefined()
            expect(noAuth.smtp.pass).toBeUndefined()
        }
    })

    it("no hace fallback silencioso si la configuración del workspace está rota", async () => {
        stored = baseRecord({ resendApiKeyEncrypted: null })
        await expect(
            resolveEmailSettingsForSend({ workspaceId: "ws-1", kind: "quote" })
        ).rejects.toBeInstanceOf(EmailConfigurationError)

        stored = baseRecord({ resendApiKeyEncrypted: "v1:invalido" })
        await expect(
            resolveEmailSettingsForSend({ workspaceId: "ws-1", kind: "quote" })
        ).rejects.toBeInstanceOf(EmailConfigurationError)
    })

    it("en modo E2E resuelve la identidad del workspace con transporte mock", async () => {
        process.env.E2E = "true"
        process.env.EMAIL_TRANSPORT = "mock"
        stored = baseRecord()
        const settings = await resolveEmailSettingsForSend({
            workspaceId: "ws-1",
            kind: "test",
        })
        expect(settings).toMatchObject({
            source: "WORKSPACE",
            configId: "cfg-1",
            transport: "mock",
            from: "Estudio Uno <facturacion@estudio.cl>",
            fromEmail: "facturacion@estudio.cl",
        })
    })
})

describe("permisos de envío de negocio", () => {
    it("con configuración activa del workspace permite enviar por membresía aunque EMAIL_ALLOWED_USERS restrinja", async () => {
        process.env.EMAIL_ALLOWED_USERS = "solo@plataforma.cl"
        stored = baseRecord()
        await expect(
            getBusinessEmailAccess({ workspaceId: "ws-1", email: "miembro@estudio.cl" })
        ).resolves.toEqual({ configured: true, canSend: true })
    })

    it("sin configuración del workspace aplica las reglas de plataforma", async () => {
        process.env.EMAIL_ALLOWED_USERS = "solo@plataforma.cl"
        await expect(
            getBusinessEmailAccess({ workspaceId: "ws-1", email: "otro@estudio.cl" })
        ).resolves.toEqual({ configured: true, canSend: false })
        await expect(
            getBusinessEmailAccess({ workspaceId: "ws-1", email: "solo@plataforma.cl" })
        ).resolves.toEqual({ configured: true, canSend: true })

        delete process.env.EMAIL_TRANSPORT
        delete process.env.RESEND_API_KEY
        await expect(
            getBusinessEmailAccess({ workspaceId: "ws-1", email: "solo@plataforma.cl" })
        ).resolves.toEqual({ configured: false, canSend: false })
    })
})

describe("alta, actualización y vista de configuración", () => {
    it("cifra los secretos al crear una configuración Resend y no los devuelve", async () => {
        const view = await upsertWorkspaceEmailConfig({
            workspaceId: "ws-1",
            actorId: "user-1",
            input: {
                provider: "RESEND",
                fromEmail: "Facturacion@Estudio.CL ",
                fromName: "Estudio Uno",
                replyTo: "Respuestas@Estudio.cl",
                apiKey: "re_nueva_key",
                webhookSecret: "whsec_c2VjcmV0bw==",
            },
        })

        expect(stored).not.toBeNull()
        expect(stored?.provider).toBe("RESEND")
        expect(stored?.fromEmail).toBe("facturacion@estudio.cl")
        expect(stored?.replyTo).toBe("respuestas@estudio.cl")
        expect(stored?.createdById).toBe("user-1")
        expect(stored?.updatedById).toBe("user-1")
        expect(stored?.enabled).toBe(true)
        expect(stored?.lastVerifiedAt).toBeNull()
        expect(stored?.resendApiKeyEncrypted).toMatch(/^v1:/)
        expect(stored?.resendApiKeyEncrypted).not.toContain("re_nueva_key")
        expect(decryptSecret(stored!.resendApiKeyEncrypted!)).toBe("re_nueva_key")
        expect(decryptSecret(stored!.resendWebhookSecretEncrypted!)).toBe(
            "whsec_c2VjcmV0bw=="
        )

        expect(view.source).toBe("WORKSPACE")
        expect(view.encryptionConfigured).toBe(true)
        expect(view.config).toMatchObject({
            id: "cfg-1",
            provider: "RESEND",
            fromEmail: "facturacion@estudio.cl",
            hasResendApiKey: true,
            hasResendWebhookSecret: true,
            hasSmtpPassword: false,
            webhookUrl: "https://crm.ejemplo.cl/api/webhooks/resend/cfg-1",
            lastError: null,
            lastErrorAt: null,
        })
        const serialized = JSON.stringify(view)
        expect(serialized).not.toContain("re_nueva_key")
        expect(serialized).not.toContain("whsec_")
        expect(serialized).not.toContain("v1:")
    })

    it("conserva los secretos guardados al actualizar sin reenviarlos", async () => {
        stored = baseRecord({
            lastVerifiedAt: new Date("2026-12-20T10:00:00.000Z"),
            lastError: "Error anterior",
            lastErrorAt: new Date("2026-12-21T10:00:00.000Z"),
        })
        const previousKey = stored.resendApiKeyEncrypted
        const previousWebhook = stored.resendWebhookSecretEncrypted

        await upsertWorkspaceEmailConfig({
            workspaceId: "ws-1",
            actorId: "user-2",
            input: {
                provider: "RESEND",
                fromEmail: "facturacion@estudio.cl",
                fromName: "Estudio Uno",
                replyTo: "",
                apiKey: "",
                webhookSecret: "",
            },
        })

        expect(stored?.resendApiKeyEncrypted).toBe(previousKey)
        expect(stored?.resendWebhookSecretEncrypted).toBe(previousWebhook)
        expect(stored?.updatedById).toBe("user-2")
        expect(stored?.lastVerifiedAt).toBeNull()
        expect(stored?.lastError).toBeNull()
        expect(stored?.lastErrorAt).toBeNull()
    })

    it("exige credenciales al crear o al cambiar de proveedor", async () => {
        await expect(
            upsertWorkspaceEmailConfig({
                workspaceId: "ws-1",
                actorId: "user-1",
                input: {
                    provider: "RESEND",
                    fromEmail: "facturacion@estudio.cl",
                    fromName: "",
                    replyTo: "",
                    apiKey: "",
                },
            })
        ).rejects.toBeInstanceOf(WorkspaceEmailConfigValidationError)

        stored = baseRecord()
        await expect(
            upsertWorkspaceEmailConfig({
                workspaceId: "ws-1",
                actorId: "user-1",
                input: {
                    provider: "GMAIL_SMTP",
                    fromEmail: "facturacion@estudio.cl",
                    fromName: "",
                    replyTo: "",
                    appPassword: "",
                },
            })
        ).rejects.toBeInstanceOf(WorkspaceEmailConfigValidationError)
    })

    it("normaliza Gmail y cifra la contraseña de aplicación sin espacios", async () => {
        await upsertWorkspaceEmailConfig({
            workspaceId: "ws-1",
            actorId: "user-1",
            input: {
                provider: "GMAIL_SMTP",
                fromEmail: "Facturacion@Gmail.com",
                fromName: "Estudio",
                replyTo: "",
                appPassword: "abcd efgh ijkl mnop",
            },
        })

        expect(stored).toMatchObject({
            provider: "GMAIL_SMTP",
            fromEmail: "facturacion@gmail.com",
            smtpHost: "smtp.gmail.com",
            smtpPort: 465,
            smtpSecure: true,
            smtpUser: "facturacion@gmail.com",
            resendApiKeyEncrypted: null,
            resendWebhookSecretEncrypted: null,
        })
        expect(stored?.smtpPasswordEncrypted).toMatch(/^v1:/)
        expect(decryptSecret(stored!.smtpPasswordEncrypted!)).toBe("abcdefghijklmnop")

        const view = await getWorkspaceEmailConfigView("ws-1")
        expect(view.source).toBe("WORKSPACE")
        expect(view.config?.smtp).toEqual({
            host: "smtp.gmail.com",
            port: 465,
            secure: true,
            user: "facturacion@gmail.com",
        })
        expect(view.config?.hasSmtpPassword).toBe(true)
        expect(view.config?.webhookUrl).toBeNull()
    })

    it("valida host, puerto, SSRF y credenciales SMTP", async () => {
        const base = {
            provider: "SMTP" as const,
            fromEmail: "correo@estudio.cl",
            fromName: "",
            replyTo: "",
            port: 587,
            secure: false,
        }
        const cases = [
            { ...base, host: "http://smtp.ejemplo.cl" },
            { ...base, host: "smtp.ejemplo.cl", port: 2526 },
            { ...base, host: "127.0.0.1" },
            { ...base, host: "localhost" },
            { ...base, host: "8.8.8.8", user: "correo@estudio.cl", password: "" },
            { ...base, host: "8.8.8.8", password: "sin-usuario" },
        ]
        for (const input of cases) {
            await expect(
                upsertWorkspaceEmailConfig({
                    workspaceId: "ws-1",
                    actorId: "user-1",
                    input,
                })
            ).rejects.toBeInstanceOf(WorkspaceEmailConfigValidationError)
        }
        expect(mocks.upsert).not.toHaveBeenCalled()
    })

    it("guarda SMTP genérico válido con contraseña cifrada", async () => {
        await upsertWorkspaceEmailConfig({
            workspaceId: "ws-1",
            actorId: "user-1",
            input: {
                provider: "SMTP",
                fromEmail: "correo@estudio.cl",
                fromName: "Estudio",
                replyTo: "",
                host: "8.8.8.8",
                port: 587,
                secure: false,
                user: "correo@estudio.cl",
                password: "smtp-secreto",
            },
        })
        expect(stored).toMatchObject({
            provider: "SMTP",
            smtpHost: "8.8.8.8",
            smtpPort: 587,
            smtpSecure: false,
            smtpUser: "correo@estudio.cl",
        })
        expect(stored?.smtpPasswordEncrypted).toMatch(/^v1:/)
        expect(decryptSecret(stored!.smtpPasswordEncrypted!)).toBe("smtp-secreto")
    })

    it("responde error de configuración del servidor si falta la clave de cifrado", async () => {
        delete process.env.EMAIL_CONFIG_ENCRYPTION_KEY
        await expect(
            upsertWorkspaceEmailConfig({
                workspaceId: "ws-1",
                actorId: "user-1",
                input: {
                    provider: "RESEND",
                    fromEmail: "facturacion@estudio.cl",
                    fromName: "",
                    replyTo: "",
                    apiKey: "re_key",
                },
            })
        ).rejects.toBeInstanceOf(EmailConfigEncryptionError)
        expect(mocks.upsert).not.toHaveBeenCalled()

        const view = await getWorkspaceEmailConfigView("ws-1")
        expect(view.encryptionConfigured).toBe(false)
        expect(view.source).toBe("PLATFORM")
        expect(view.config).toBeNull()
    })

    it("elimina la configuración y devuelve si existía y su proveedor", async () => {
        stored = baseRecord({ provider: "SMTP" })
        await expect(removeWorkspaceEmailConfig("ws-1")).resolves.toEqual({
            removed: true,
            provider: "SMTP",
        })
        await expect(removeWorkspaceEmailConfig("ws-1")).resolves.toEqual({
            removed: false,
            provider: null,
        })
    })

    it("marca verificación y último error sin exponer secretos", async () => {
        await markWorkspaceEmailConfigVerified("cfg-1")
        expect(mocks.updateMany).toHaveBeenCalledWith({
            where: { id: "cfg-1", enabled: true },
            data: expect.objectContaining({
                lastVerifiedAt: expect.any(Date),
                lastError: null,
                lastErrorAt: null,
            }),
        })

        mocks.updateMany.mockClear()
        await markWorkspaceEmailConfigError("cfg-1", "Error sanitizado")
        expect(mocks.updateMany).toHaveBeenCalledWith({
            where: { id: "cfg-1" },
            data: expect.objectContaining({
                lastError: "Error sanitizado",
                lastErrorAt: expect.any(Date),
            }),
        })
    })
})
