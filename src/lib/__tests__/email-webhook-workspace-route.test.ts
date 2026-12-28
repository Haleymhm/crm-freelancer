import { createHmac } from "node:crypto"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { NextRequest } from "next/server"

const mocks = vi.hoisted(() => ({
    findUnique: vi.fn(),
    applyEmailDeliveryEvent: vi.fn(),
}))

vi.mock("@/lib/prisma", () => ({
    prisma: {
        workspaceEmailConfig: {
            findUnique: mocks.findUnique,
        },
    },
}))

vi.mock("@/lib/email", async () => {
    const encryption = await vi.importActual<typeof import("@/lib/email/encryption")>(
        "@/lib/email/encryption"
    )
    const webhook = await vi.importActual<typeof import("@/lib/email/resend-webhook")>(
        "@/lib/email/resend-webhook"
    )
    return {
        decryptSecret: encryption.decryptSecret,
        parseResendWebhookEvent: webhook.parseResendWebhookEvent,
        verifyResendWebhookSignature: webhook.verifyResendWebhookSignature,
        applyEmailDeliveryEvent: mocks.applyEmailDeliveryEvent,
    }
})

import { POST } from "@/app/api/webhooks/resend/[configId]/route"
import { encryptSecret } from "@/lib/email/encryption"

const KEY = Buffer.alloc(32, 31).toString("base64")
const SECRET = "whsec_" + Buffer.from("secreto-workspace").toString("base64")
const ORIGINAL = { ...process.env }

function sign(payload: string, secret = SECRET, timestampSeconds?: number): Headers {
    const timestamp = timestampSeconds ?? Math.floor(Date.now() / 1000)
    const id = "msg_cfg_test"
    const key = Buffer.from(secret.slice("whsec_".length), "base64")
    const signature = createHmac("sha256", key)
        .update(`${id}.${timestamp}.${payload}`)
        .digest("base64")
    return new Headers({
        "svix-id": id,
        "svix-timestamp": String(timestamp),
        "svix-signature": `v1,${signature}`,
    })
}

function request(payload: string, headers: Headers): NextRequest {
    return new NextRequest("http://localhost/api/webhooks/resend/cfg-1", {
        method: "POST",
        headers,
        body: payload,
    })
}

function routeContext(configId = "cfg-1") {
    return { params: Promise.resolve({ configId }) }
}

function configRecord(overrides: Record<string, unknown> = {}) {
    return {
        id: "cfg-1",
        workspaceId: "ws-1",
        provider: "RESEND",
        enabled: true,
        resendWebhookSecretEncrypted: encryptSecret(SECRET),
        ...overrides,
    }
}

beforeEach(() => {
    Reflect.set(process.env, "NODE_ENV", "test")
    process.env.EMAIL_CONFIG_ENCRYPTION_KEY = KEY
    mocks.findUnique.mockReset()
    mocks.applyEmailDeliveryEvent.mockReset().mockResolvedValue({ matched: true, status: "DELIVERED" })
})

afterEach(() => {
    for (const key of ["NODE_ENV", "EMAIL_CONFIG_ENCRYPTION_KEY"]) {
        if (ORIGINAL[key] === undefined) delete process.env[key]
        else process.env[key] = ORIGINAL[key]
    }
    vi.restoreAllMocks()
})

describe("webhook de Resend por configuración de workspace", () => {
    const payload = JSON.stringify({
        type: "email.delivered",
        created_at: "2026-12-28T12:00:00.000Z",
        data: { email_id: "re_ws_1", to: ["cliente@ejemplo.cl"] },
    })

    it("ignora con 200 configuración desconocida, deshabilitada o sin secreto", async () => {
        mocks.findUnique.mockResolvedValue(null)
        let response = await POST(request(payload, sign(payload)), routeContext("desconocida"))
        expect(response.status).toBe(200)
        await expect(response.json()).resolves.toEqual({ received: true, ignored: true })

        for (const overrides of [
            { enabled: false },
            { provider: "SMTP" },
            { resendWebhookSecretEncrypted: null },
        ]) {
            mocks.findUnique.mockResolvedValue(configRecord(overrides))
            response = await POST(request(payload, sign(payload)), routeContext())
            expect(response.status).toBe(200)
            await expect(response.json()).resolves.toEqual({ received: true, ignored: true })
        }
        expect(mocks.applyEmailDeliveryEvent).not.toHaveBeenCalled()
    })

    it("responde 200 ignorado si el secreto cifrado no se puede descifrar", async () => {
        const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {})
        mocks.findUnique.mockResolvedValue(
            configRecord({ resendWebhookSecretEncrypted: "v1:roto" })
        )
        const response = await POST(request(payload, sign(payload)), routeContext())
        expect(response.status).toBe(200)
        await expect(response.json()).resolves.toEqual({ received: true, ignored: true })
        expect(consoleSpy).toHaveBeenCalledWith(
            "workspace_email_webhook_secret_unavailable",
            { configId: "cfg-1" }
        )
        expect(mocks.applyEmailDeliveryEvent).not.toHaveBeenCalled()
    })

    it("rechaza con 401 una firma inválida o un timestamp antiguo", async () => {
        mocks.findUnique.mockResolvedValue(configRecord())

        const badSignature = sign(payload, SECRET)
        badSignature.set("svix-signature", "v1,AAAA")
        let response = await POST(request(payload, badSignature), routeContext())
        expect(response.status).toBe(401)
        await expect(response.json()).resolves.toEqual({ error: "Firma inválida" })

        const oldTimestamp = Math.floor(Date.now() / 1000) - 3600
        response = await POST(
            request(payload, sign(payload, SECRET, oldTimestamp)),
            routeContext()
        )
        expect(response.status).toBe(401)
        expect(mocks.applyEmailDeliveryEvent).not.toHaveBeenCalled()
    })

    it("valida la firma y aplica el evento solo a la configuración y workspace", async () => {
        mocks.findUnique.mockResolvedValue(configRecord())
        const response = await POST(request(payload, sign(payload)), routeContext())
        expect(response.status).toBe(200)
        await expect(response.json()).resolves.toEqual({
            received: true,
            matched: true,
            status: "DELIVERED",
        })
        expect(mocks.findUnique).toHaveBeenCalledWith(
            expect.objectContaining({ where: { id: "cfg-1" } })
        )
        expect(mocks.applyEmailDeliveryEvent).toHaveBeenCalledWith({
            providerMessageId: "re_ws_1",
            eventType: "email.delivered",
            occurredAt: new Date("2026-12-28T12:00:00.000Z"),
            error: null,
            configSource: "WORKSPACE",
            emailConfigId: "cfg-1",
            workspaceId: "ws-1",
        })
    })

    it("ignora eventos desconocidos de forma idempotente", async () => {
        mocks.findUnique.mockResolvedValue(configRecord())
        const unknownPayload = JSON.stringify({
            type: "email.opened",
            created_at: "2026-12-28T12:00:00.000Z",
            data: { email_id: "re_ws_1" },
        })
        mocks.applyEmailDeliveryEvent.mockResolvedValueOnce({ matched: false })
        const response = await POST(
            request(unknownPayload, sign(unknownPayload)),
            routeContext()
        )
        expect(response.status).toBe(200)
        await expect(response.json()).resolves.toEqual({
            received: true,
            matched: false,
        })
        expect(mocks.applyEmailDeliveryEvent).toHaveBeenCalledTimes(1)
    })
})
