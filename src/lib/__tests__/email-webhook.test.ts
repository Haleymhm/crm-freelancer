import { createHmac } from "node:crypto"
import { describe, expect, it } from "vitest"
import {
    mapResendEventToStatus,
    mergeEmailSendStatus,
    parseResendWebhookEvent,
    verifyResendWebhookSignature,
} from "@/lib/email/resend-webhook"

const SECRET = "whsec_" + Buffer.from("secreto-de-prueba").toString("base64")

function signedHeaders(payload: string, timestampSeconds: number, secret = SECRET) {
    const id = "msg_test_123"
    const key = Buffer.from(secret.slice("whsec_".length), "base64")
    const signature = createHmac("sha256", key)
        .update(`${id}.${timestampSeconds}.${payload}`)
        .digest("base64")
    return new Headers({
        "svix-id": id,
        "svix-timestamp": String(timestampSeconds),
        "svix-signature": `v1,${signature}`,
    })
}

describe("firma de webhook de Resend", () => {
    it("acepta una firma Svix válida y vigente", () => {
        const payload = JSON.stringify({ type: "email.bounced", data: { email_id: "abc" } })
        const nowMs = 1_800_000_000_000
        const timestampSeconds = Math.floor(nowMs / 1000)
        expect(
            verifyResendWebhookSignature({
                payload,
                headers: signedHeaders(payload, timestampSeconds),
                secret: SECRET,
                nowMs,
            })
        ).toBe(true)
    })

    it("rechaza firma alterada, secreto incorrecto o timestamp antiguo", () => {
        const payload = JSON.stringify({ type: "email.bounced", data: { email_id: "abc" } })
        const nowMs = 1_800_000_000_000
        const timestampSeconds = Math.floor(nowMs / 1000)
        const headers = signedHeaders(payload, timestampSeconds)

        expect(
            verifyResendWebhookSignature({
                payload: payload + " ",
                headers,
                secret: SECRET,
                nowMs,
            })
        ).toBe(false)

        expect(
            verifyResendWebhookSignature({
                payload,
                headers,
                secret: "whsec_" + Buffer.from("otro").toString("base64"),
                nowMs,
            })
        ).toBe(false)

        expect(
            verifyResendWebhookSignature({
                payload,
                headers,
                secret: SECRET,
                nowMs: nowMs + 301_000,
            })
        ).toBe(false)
    })

    it("acepta si una de varias firmas coincide", () => {
        const payload = "{}"
        const nowMs = 1_800_000_000_000
        const timestampSeconds = Math.floor(nowMs / 1000)
        const headers = signedHeaders(payload, timestampSeconds)
        const original = headers.get("svix-signature")
        headers.set("svix-signature", `v1,AAAA ${original}`)
        expect(
            verifyResendWebhookSignature({
                payload,
                headers,
                secret: SECRET,
                nowMs,
            })
        ).toBe(true)
    })
})

describe("eventos de entrega de Resend", () => {
    it("mapea los eventos de estado conocidos", () => {
        expect(mapResendEventToStatus("email.sent")).toBe("SENT")
        expect(mapResendEventToStatus("email.delivery_delayed")).toBe("DELAYED")
        expect(mapResendEventToStatus("email.delivered")).toBe("DELIVERED")
        expect(mapResendEventToStatus("email.bounced")).toBe("BOUNCED")
        expect(mapResendEventToStatus("email.complained")).toBe("COMPLAINED")
        expect(mapResendEventToStatus("email.failed")).toBe("FAILED")
        expect(mapResendEventToStatus("email.opened")).toBeNull()
    })

    it("no retrocede estados terminales ante eventos fuera de orden", () => {
        expect(mergeEmailSendStatus("SENT", "DELIVERED")).toBe("DELIVERED")
        expect(mergeEmailSendStatus("DELIVERED", "SENT")).toBe("DELIVERED")
        expect(mergeEmailSendStatus("DELIVERED", "BOUNCED")).toBe("BOUNCED")
        expect(mergeEmailSendStatus("BOUNCED", "COMPLAINED")).toBe("COMPLAINED")
        expect(mergeEmailSendStatus("COMPLAINED", "BOUNCED")).toBe("COMPLAINED")
    })

    it("extrae email_id y detalle del rebote del payload", () => {
        const parsed = parseResendWebhookEvent({
            type: "email.bounced",
            created_at: "2026-12-28T10:00:00.000Z",
            data: {
                email_id: "re_abc",
                to: ["cliente@gmail.com"],
                bounce: { message: "550 5.1.1 The email account does not exist" },
            },
        })
        expect(parsed).toEqual({
            eventType: "email.bounced",
            providerMessageId: "re_abc",
            occurredAt: new Date("2026-12-28T10:00:00.000Z"),
            error: "550 5.1.1 The email account does not exist",
        })
    })

    it("ignora payloads sin identificador o sin tipo", () => {
        expect(parseResendWebhookEvent(null)).toBeNull()
        expect(parseResendWebhookEvent({ type: "email.bounced", data: {} })).toBeNull()
        expect(parseResendWebhookEvent({ data: { email_id: "re_abc" } })).toBeNull()
    })
})
