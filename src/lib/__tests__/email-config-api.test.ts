import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { NextRequest } from "next/server"

const mocks = vi.hoisted(() => {
    class EmailConfigEncryptionError extends Error {}
    class WorkspaceEmailConfigValidationError extends Error {}
    class EmailConfigurationError extends Error {}
    class EmailDeliveryError extends Error {}
    return {
        EmailConfigEncryptionError,
        WorkspaceEmailConfigValidationError,
        EmailConfigurationError,
        EmailDeliveryError,
        getActor: vi.fn(),
        isSameOrigin: vi.fn(),
        configLimit: vi.fn(),
        testLimit: vi.fn(),
        recordAudit: vi.fn(),
        getView: vi.fn(),
        upsert: vi.fn(),
        remove: vi.fn(),
        getActiveConfigId: vi.fn(),
        markError: vi.fn(),
        markVerified: vi.fn(),
        resolve: vi.fn(),
        sendTracked: vi.fn(),
        verify: vi.fn(),
        consumeQuota: vi.fn(),
        limitReached: vi.fn(),
        renderTestEmail: vi.fn(),
    }
})

vi.mock("@/lib/workspaces/guards", () => ({
    getWorkspaceActor: mocks.getActor,
    actorCan: (actor: { role: string }, permission: string) =>
        permission === "emailConfig.manage" &&
        (actor.role === "OWNER" || actor.role === "ADMIN"),
}))

vi.mock("@/lib/http/same-origin", () => ({
    isSameOrigin: mocks.isSameOrigin,
}))

vi.mock("@/lib/rate-limit", () => ({
    workspaceEmailConfigLimiter: { limit: mocks.configLimit },
    workspaceEmailTestLimiter: { limit: mocks.testLimit },
}))

vi.mock("@/lib/workspaces/audit", () => ({
    WORKSPACE_AUDIT_ACTIONS: {
        EMAIL_CONFIG_UPDATED: "EMAIL_CONFIG_UPDATED",
        EMAIL_CONFIG_TESTED: "EMAIL_CONFIG_TESTED",
        EMAIL_CONFIG_REMOVED: "EMAIL_CONFIG_REMOVED",
    },
    recordWorkspaceAudit: mocks.recordAudit,
}))

vi.mock("@/lib/email", () => ({
    EmailConfigEncryptionError: mocks.EmailConfigEncryptionError,
    WorkspaceEmailConfigValidationError: mocks.WorkspaceEmailConfigValidationError,
    EmailConfigurationError: mocks.EmailConfigurationError,
    EmailDeliveryError: mocks.EmailDeliveryError,
    getWorkspaceEmailConfigView: mocks.getView,
    upsertWorkspaceEmailConfig: mocks.upsert,
    removeWorkspaceEmailConfig: mocks.remove,
    getActiveWorkspaceEmailConfigId: mocks.getActiveConfigId,
    markWorkspaceEmailConfigError: mocks.markError,
    markWorkspaceEmailConfigVerified: mocks.markVerified,
    resolveEmailSettingsForSend: mocks.resolve,
    sendTrackedEmail: mocks.sendTracked,
    verifyEmailConnection: mocks.verify,
}))

vi.mock("@/lib/email-templates", () => ({
    renderTestEmail: mocks.renderTestEmail,
}))

vi.mock("@/lib/antiabuse/email-quota", () => ({
    consumeEmailQuota: mocks.consumeQuota,
    emailQuotaErrorMessage: () => "Alcanzaste el límite diario de correos.",
}))

vi.mock("@/lib/billing/http", () => ({
    limitReachedResponse: mocks.limitReached,
}))

import {
    DELETE,
    GET,
    PUT,
} from "@/app/api/ajustes/correo/route"
import { POST as POST_TEST } from "@/app/api/ajustes/correo/test/route"

const ORIGINAL = { ...process.env }

const OWNER = {
    userId: "user-1",
    workspaceId: "ws-1",
    role: "OWNER",
    email: "owner@estudio.cl",
    name: "Owner",
    impersonating: false,
}
const ADMIN = { ...OWNER, userId: "user-2", role: "ADMIN" }
const MEMBER = { ...OWNER, userId: "user-3", role: "MEMBER" }
const IMPERSONATED = { ...OWNER, impersonating: true }

const EMPTY_VIEW = {
    source: "PLATFORM",
    platformConfigured: true,
    encryptionConfigured: true,
    config: null,
}

const WORKSPACE_VIEW = {
    source: "WORKSPACE",
    platformConfigured: true,
    encryptionConfigured: true,
    config: {
        id: "cfg-1",
        provider: "RESEND",
        fromEmail: "facturacion@estudio.cl",
        fromName: "Estudio Uno",
        replyTo: null,
        enabled: true,
        lastVerifiedAt: null,
        lastError: null,
        lastErrorAt: null,
        smtp: null,
        hasResendApiKey: true,
        hasResendWebhookSecret: true,
        hasSmtpPassword: false,
        webhookUrl: "https://crm.ejemplo.cl/api/webhooks/resend/cfg-1",
    },
}

const WORKSPACE_SETTINGS = {
    source: "WORKSPACE" as const,
    configId: "cfg-1",
    from: "Estudio Uno <facturacion@estudio.cl>",
    fromEmail: "facturacion@estudio.cl",
    replyTo: "respuestas@estudio.cl",
    transport: "resend" as const,
    apiKey: "re_secreto_workspace",
}

const PLATFORM_SETTINGS = {
    source: "PLATFORM" as const,
    configId: null,
    from: "Plataforma <hola@plataforma.cl>",
    fromEmail: "hola@plataforma.cl",
    transport: "mock" as const,
}

function putRequest(payload: unknown): NextRequest {
    return new NextRequest("http://localhost/api/ajustes/correo", {
        method: "PUT",
        headers: {
            "content-type": "application/json",
            "x-forwarded-for": "203.0.113.7",
        },
        body: JSON.stringify(payload),
    })
}

function deleteRequest(): NextRequest {
    return new NextRequest("http://localhost/api/ajustes/correo", {
        method: "DELETE",
        headers: { "x-forwarded-for": "203.0.113.7" },
    })
}

function testRequest(): NextRequest {
    return new NextRequest("http://localhost/api/ajustes/correo/test", {
        method: "POST",
        headers: { "x-forwarded-for": "203.0.113.7" },
    })
}

beforeEach(() => {
    Reflect.set(process.env, "NODE_ENV", "test")
    mocks.getActor.mockReset().mockResolvedValue(OWNER)
    mocks.isSameOrigin.mockReset().mockReturnValue(true)
    mocks.configLimit.mockReset().mockResolvedValue({ success: true, remaining: 10 })
    mocks.testLimit.mockReset().mockResolvedValue({ success: true, remaining: 4 })
    mocks.recordAudit.mockReset().mockResolvedValue(undefined)
    mocks.getView.mockReset().mockResolvedValue(EMPTY_VIEW)
    mocks.upsert.mockReset().mockResolvedValue(WORKSPACE_VIEW)
    mocks.remove.mockReset().mockResolvedValue({ removed: true, provider: "RESEND" })
    mocks.getActiveConfigId.mockReset().mockResolvedValue(null)
    mocks.markError.mockReset().mockResolvedValue(undefined)
    mocks.markVerified.mockReset().mockResolvedValue(undefined)
    mocks.resolve.mockReset().mockResolvedValue(WORKSPACE_SETTINGS)
    mocks.sendTracked.mockReset().mockResolvedValue({
        messageId: "re_ws_1",
        provider: "resend",
        emailSendId: "send-1",
    })
    mocks.verify.mockReset().mockResolvedValue(undefined)
    mocks.consumeQuota.mockReset().mockResolvedValue({
        allowed: true,
        reason: "OK",
        used: 1,
        limit: 50,
        suspended: false,
        emailSendId: "send-1",
    })
    mocks.limitReached.mockReset().mockReturnValue(
        new Response(JSON.stringify({ code: "LIMIT_REACHED" }), { status: 402 })
    )
    mocks.renderTestEmail.mockReset().mockReturnValue({
        subject: "Prueba de correo — CRM Freelancer",
        html: "<p>Prueba</p>",
        text: "Prueba",
    })
})

afterEach(() => {
    if (ORIGINAL.NODE_ENV === undefined) Reflect.deleteProperty(process.env, "NODE_ENV")
    else Reflect.set(process.env, "NODE_ENV", ORIGINAL.NODE_ENV)
    vi.restoreAllMocks()
})

describe("API /api/ajustes/correo", () => {
    it("GET exige sesión y rol OWNER/ADMIN y devuelve la vista enmascarada", async () => {
        mocks.getActor.mockResolvedValueOnce(null)
        let response = await GET()
        expect(response.status).toBe(401)

        mocks.getActor.mockResolvedValueOnce(MEMBER)
        response = await GET()
        expect(response.status).toBe(403)

        mocks.getActor.mockResolvedValueOnce(ADMIN)
        mocks.getView.mockResolvedValueOnce(WORKSPACE_VIEW)
        response = await GET()
        expect(response.status).toBe(200)
        const body = await response.json()
        expect(body).toEqual(WORKSPACE_VIEW)
        expect(JSON.stringify(body)).not.toContain("re_")
        expect(JSON.stringify(body)).not.toContain("v1:")
    })

    it("PUT rechaza origen inválido, MEMBER, impersonación y rate limit", async () => {
        const payload = {
            provider: "RESEND",
            fromEmail: "facturacion@estudio.cl",
            fromName: "Estudio Uno",
            replyTo: "",
            apiKey: "re_secreto_workspace",
            webhookSecret: "whsec_c2VjcmV0bw==",
        }

        mocks.isSameOrigin.mockReturnValueOnce(false)
        expect((await PUT(putRequest(payload))).status).toBe(403)

        mocks.getActor.mockResolvedValueOnce(MEMBER)
        expect((await PUT(putRequest(payload))).status).toBe(403)

        mocks.getActor.mockResolvedValueOnce(IMPERSONATED)
        expect((await PUT(putRequest(payload))).status).toBe(403)

        mocks.configLimit.mockResolvedValueOnce({ success: false, remaining: 0 })
        expect((await PUT(putRequest(payload))).status).toBe(429)

        expect(mocks.upsert).not.toHaveBeenCalled()
        expect(mocks.recordAudit).not.toHaveBeenCalled()
    })

    it("PUT valida el cuerpo con Zod", async () => {
        mocks.getActor.mockResolvedValueOnce(ADMIN)
        const response = await PUT(
            putRequest({
                provider: "RESEND",
                fromEmail: "no-es-correo",
                apiKey: "re_key",
            })
        )
        expect(response.status).toBe(400)
        const body = await response.json()
        expect(body.error).toBe("Datos inválidos")
        expect(mocks.upsert).not.toHaveBeenCalled()
    })

    it("PUT guarda la configuración cifrada y audita sin secretos", async () => {
        mocks.getView.mockResolvedValueOnce(WORKSPACE_VIEW)
        const response = await PUT(
            putRequest({
                provider: "RESEND",
                fromEmail: " Facturacion@Estudio.CL ",
                fromName: "Estudio Uno",
                replyTo: "respuestas@estudio.cl",
                apiKey: "re_secreto_workspace",
                webhookSecret: "whsec_c2VjcmV0bw==",
            })
        )
        expect(response.status).toBe(200)
        await expect(response.json()).resolves.toEqual(WORKSPACE_VIEW)

        expect(mocks.upsert).toHaveBeenCalledWith({
            workspaceId: "ws-1",
            actorId: "user-1",
            input: expect.objectContaining({
                provider: "RESEND",
                fromEmail: "facturacion@estudio.cl",
                fromName: "Estudio Uno",
                replyTo: "respuestas@estudio.cl",
                apiKey: "re_secreto_workspace",
                webhookSecret: "whsec_c2VjcmV0bw==",
            }),
        })
        expect(mocks.recordAudit).toHaveBeenCalledTimes(1)
        const auditCall = mocks.recordAudit.mock.calls[0][0]
        expect(auditCall).toMatchObject({
            workspaceId: "ws-1",
            actorId: "user-1",
            actorEmail: "owner@estudio.cl",
            action: "EMAIL_CONFIG_UPDATED",
            ip: "203.0.113.7",
            metadata: {
                provider: "RESEND",
                fromEmail: "facturacion@estudio.cl",
                secretRotated: true,
                webhookSecretRotated: true,
                hasWebhookSecret: true,
            },
        })
        const serialized = JSON.stringify(auditCall)
        expect(serialized).not.toContain("re_secreto_workspace")
        expect(serialized).not.toContain("whsec_")
    })

    it("PUT informa 503 si falta cifrado y 400 si la configuración es inválida", async () => {
        const payload = {
            provider: "GMAIL_SMTP",
            fromEmail: "facturacion@estudio.cl",
            appPassword: "abcd efgh ijkl mnop",
        }
        mocks.upsert.mockRejectedValueOnce(
            new mocks.EmailConfigEncryptionError(
                "El cifrado de configuración de correo no está configurado en el servidor."
            )
        )
        let response = await PUT(putRequest(payload))
        expect(response.status).toBe(503)
        await expect(response.json()).resolves.toEqual({
            error: "El cifrado de configuración de correo no está configurado en el servidor.",
        })
        expect(mocks.recordAudit).not.toHaveBeenCalled()

        mocks.upsert.mockRejectedValueOnce(
            new mocks.WorkspaceEmailConfigValidationError("El servidor SMTP no es válido.")
        )
        response = await PUT(putRequest(payload))
        expect(response.status).toBe(400)
        await expect(response.json()).resolves.toEqual({
            error: "El servidor SMTP no es válido.",
        })
    })

    it("DELETE vuelve a plataforma, audita y respeta permisos", async () => {
        mocks.getActor.mockResolvedValueOnce(MEMBER)
        expect((await DELETE(deleteRequest())).status).toBe(403)

        mocks.getActor.mockResolvedValueOnce(IMPERSONATED)
        expect((await DELETE(deleteRequest())).status).toBe(403)

        mocks.getActor.mockResolvedValueOnce(OWNER)
        mocks.remove.mockResolvedValueOnce({ removed: false, provider: null })
        let response = await DELETE(deleteRequest())
        expect(response.status).toBe(200)
        expect(mocks.recordAudit).not.toHaveBeenCalled()

        mocks.getActor.mockResolvedValueOnce(OWNER)
        mocks.remove.mockResolvedValueOnce({ removed: true, provider: "RESEND" })
        mocks.getView.mockResolvedValueOnce(EMPTY_VIEW)
        response = await DELETE(deleteRequest())
        expect(response.status).toBe(200)
        await expect(response.json()).resolves.toEqual(EMPTY_VIEW)
        expect(mocks.recordAudit).toHaveBeenCalledWith(
            expect.objectContaining({
                workspaceId: "ws-1",
                actorId: "user-1",
                action: "EMAIL_CONFIG_REMOVED",
                metadata: { provider: "RESEND" },
            })
        )
    })
})

describe("API /api/ajustes/correo/test", () => {
    it("rechaza origen inválido, sesión ausente, MEMBER, impersonación y rate limit", async () => {
        mocks.isSameOrigin.mockReturnValueOnce(false)
        expect((await POST_TEST(testRequest())).status).toBe(403)

        mocks.getActor.mockResolvedValueOnce(null)
        expect((await POST_TEST(testRequest())).status).toBe(401)

        mocks.getActor.mockResolvedValueOnce(MEMBER)
        expect((await POST_TEST(testRequest())).status).toBe(403)

        mocks.getActor.mockResolvedValueOnce(IMPERSONATED)
        expect((await POST_TEST(testRequest())).status).toBe(403)

        mocks.testLimit.mockResolvedValueOnce({ success: false, remaining: 0 })
        expect((await POST_TEST(testRequest())).status).toBe(429)

        expect(mocks.verify).not.toHaveBeenCalled()
        expect(mocks.consumeQuota).not.toHaveBeenCalled()
    })

    it("envía la prueba con la configuración del workspace, consume cuota y marca verificado", async () => {
        const response = await POST_TEST(testRequest())
        expect(response.status).toBe(200)
        await expect(response.json()).resolves.toEqual({
            ok: true,
            messageId: "re_ws_1",
        })

        expect(mocks.resolve).toHaveBeenCalledWith({
            workspaceId: "ws-1",
            kind: "test",
        })
        expect(mocks.verify).toHaveBeenCalledWith(WORKSPACE_SETTINGS)
        expect(mocks.consumeQuota).toHaveBeenCalledWith(
            "user-1",
            "test",
            "owner@estudio.cl",
            "ws-1"
        )
        expect(mocks.sendTracked).toHaveBeenCalledWith({
            userId: "user-1",
            workspaceId: "ws-1",
            kind: "test",
            emailSendId: "send-1",
            to: "owner@estudio.cl",
            subject: "Prueba de correo — CRM Freelancer",
            html: "<p>Prueba</p>",
            text: "Prueba",
            replyTo: "owner@estudio.cl",
        })
        expect(mocks.markVerified).toHaveBeenCalledWith("cfg-1")
        expect(mocks.recordAudit).toHaveBeenCalledWith(
            expect.objectContaining({
                action: "EMAIL_CONFIG_TESTED",
                actorId: "user-1",
                workspaceId: "ws-1",
                metadata: {
                    success: true,
                    result: "SENT",
                    provider: "resend",
                    source: "WORKSPACE",
                    fromEmail: "facturacion@estudio.cl",
                },
            })
        )
        expect(JSON.stringify(mocks.recordAudit.mock.calls)).not.toContain(
            "re_secreto_workspace"
        )
    })

    it("usa configuración de plataforma como fallback sin marcarla como verificada", async () => {
        mocks.resolve.mockResolvedValueOnce(PLATFORM_SETTINGS)
        mocks.sendTracked.mockResolvedValueOnce({
            messageId: "e2e-1@example.invalid",
            provider: "mock",
            emailSendId: "send-1",
        })
        const response = await POST_TEST(testRequest())
        expect(response.status).toBe(200)
        expect(mocks.verify).toHaveBeenCalledWith(PLATFORM_SETTINGS)
        expect(mocks.markVerified).not.toHaveBeenCalled()
        expect(mocks.recordAudit).toHaveBeenCalledWith(
            expect.objectContaining({
                metadata: expect.objectContaining({
                    success: true,
                    result: "SENT",
                    provider: "mock",
                    source: "PLATFORM",
                }),
            })
        )
    })

    it("registra error de configuración del workspace sin consumir cuota", async () => {
        mocks.resolve.mockRejectedValueOnce(
            new mocks.EmailConfigurationError(
                "Falta configurar la API key de Resend del workspace."
            )
        )
        mocks.getActiveConfigId.mockResolvedValueOnce("cfg-1")

        const response = await POST_TEST(testRequest())
        expect(response.status).toBe(503)
        await expect(response.json()).resolves.toEqual({
            error: "Falta configurar la API key de Resend del workspace.",
        })
        expect(mocks.markError).toHaveBeenCalledWith(
            "cfg-1",
            "Falta configurar la API key de Resend del workspace."
        )
        expect(mocks.verify).not.toHaveBeenCalled()
        expect(mocks.consumeQuota).not.toHaveBeenCalled()
        expect(mocks.recordAudit).toHaveBeenCalledWith(
            expect.objectContaining({
                action: "EMAIL_CONFIG_TESTED",
                metadata: { success: false, result: "CONFIG_ERROR" },
            })
        )
    })

    it("si falla la verificación no consume cuota y responde 502", async () => {
        mocks.verify.mockRejectedValueOnce(
            new mocks.EmailDeliveryError("Credenciales SMTP inválidas.")
        )
        const response = await POST_TEST(testRequest())
        expect(response.status).toBe(502)
        await expect(response.json()).resolves.toEqual({
            error: "Credenciales SMTP inválidas.",
        })
        expect(mocks.markError).toHaveBeenCalledWith("cfg-1", "Credenciales SMTP inválidas.")
        expect(mocks.consumeQuota).not.toHaveBeenCalled()
        expect(mocks.recordAudit).toHaveBeenCalledWith(
            expect.objectContaining({
                metadata: expect.objectContaining({
                    success: false,
                    result: "VERIFY_FAILED",
                }),
            })
        )
    })

    it("respeta la cuota diaria y el límite del plan", async () => {
        mocks.consumeQuota.mockResolvedValueOnce({
            allowed: false,
            reason: "DAILY_QUOTA",
            used: 50,
            limit: 50,
            suspended: true,
        })
        let response = await POST_TEST(testRequest())
        expect(response.status).toBe(429)
        await expect(response.json()).resolves.toEqual({
            error: "Alcanzaste el límite diario de correos.",
        })
        expect(mocks.sendTracked).not.toHaveBeenCalled()

        mocks.consumeQuota.mockResolvedValueOnce({
            allowed: false,
            reason: "PLAN_LIMIT",
            suspended: false,
            evaluation: { allowed: false },
        })
        response = await POST_TEST(testRequest())
        expect(response.status).toBe(402)
        expect(mocks.limitReached).toHaveBeenCalled()
        expect(mocks.sendTracked).not.toHaveBeenCalled()
    })

    it("si falla el envío registra el error sanitizado y responde 502", async () => {
        mocks.sendTracked.mockRejectedValueOnce(
            new mocks.EmailDeliveryError("No se pudo conectar con Resend. Intenta nuevamente más tarde.")
        )
        const response = await POST_TEST(testRequest())
        expect(response.status).toBe(502)
        expect(mocks.markError).toHaveBeenCalledWith(
            "cfg-1",
            "No se pudo conectar con Resend. Intenta nuevamente más tarde."
        )
        expect(mocks.markVerified).not.toHaveBeenCalled()
        expect(mocks.recordAudit).toHaveBeenCalledWith(
            expect.objectContaining({
                metadata: expect.objectContaining({
                    success: false,
                    result: "SEND_FAILED",
                    provider: "resend",
                    source: "WORKSPACE",
                }),
            })
        )
    })
})
