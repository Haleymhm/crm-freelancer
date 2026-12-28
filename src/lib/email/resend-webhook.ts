import "server-only"
import { createHmac, timingSafeEqual } from "node:crypto"
import type { EmailSendStatus } from "@prisma/client"

const DEFAULT_TOLERANCE_SECONDS = 300

interface HeaderReader {
    get(name: string): string | null
}

function decodeWebhookSecret(secret: string): Buffer | null {
    const trimmed = secret.trim()
    if (!trimmed) return null
    if (trimmed.startsWith("whsec_")) {
        const key = Buffer.from(trimmed.slice("whsec_".length), "base64")
        return key.length > 0 ? key : null
    }
    return Buffer.from(trimmed, "utf8")
}

/**
 * Verifica la firma Svix que Resend envía en los webhooks. El payload debe ser
 * el cuerpo crudo recibido; la tolerancia evita aceptar eventos reenviados
 * antiguos fuera de la ventana permitida.
 */
export function verifyResendWebhookSignature(input: {
    payload: string
    headers: HeaderReader
    secret: string
    nowMs?: number
    toleranceSeconds?: number
}): boolean {
    const id = input.headers.get("svix-id")?.trim()
    const timestamp = input.headers.get("svix-timestamp")?.trim()
    const signature = input.headers.get("svix-signature")?.trim()
    if (!id || !timestamp || !signature || !/^\d+$/.test(timestamp)) return false

    const timestampSeconds = Number(timestamp)
    const nowSeconds = Math.floor((input.nowMs ?? Date.now()) / 1000)
    const tolerance = input.toleranceSeconds ?? DEFAULT_TOLERANCE_SECONDS
    if (Math.abs(nowSeconds - timestampSeconds) > tolerance) return false

    const key = decodeWebhookSecret(input.secret)
    if (!key) return false

    const expected = createHmac("sha256", key)
        .update(`${id}.${timestamp}.${input.payload}`)
        .digest("base64")
    const expectedBuffer = Buffer.from(expected, "utf8")

    for (const entry of signature.split(/\s+/)) {
        const separator = entry.indexOf(",")
        if (separator === -1) continue
        const version = entry.slice(0, separator)
        if (version !== "v1") continue
        const provided = Buffer.from(entry.slice(separator + 1), "utf8")
        if (
            provided.length === expectedBuffer.length &&
            timingSafeEqual(provided, expectedBuffer)
        ) {
            return true
        }
    }

    return false
}

const STATUS_RANK: Record<EmailSendStatus, number> = {
    PENDING: 0,
    SENT: 1,
    DELAYED: 2,
    DELIVERED: 3,
    FAILED: 4,
    BOUNCED: 4,
    COMPLAINED: 5,
}

export function mapResendEventToStatus(
    eventType: string
): EmailSendStatus | null {
    switch (eventType) {
        case "email.sent":
            return "SENT"
        case "email.delivery_delayed":
            return "DELAYED"
        case "email.delivered":
            return "DELIVERED"
        case "email.bounced":
            return "BOUNCED"
        case "email.failed":
            return "FAILED"
        case "email.complained":
            return "COMPLAINED"
        default:
            return null
    }
}

/** Evita que eventos fuera de orden retrocedan un estado terminal. */
export function mergeEmailSendStatus(
    current: EmailSendStatus,
    incoming: EmailSendStatus
): EmailSendStatus {
    return STATUS_RANK[incoming] > STATUS_RANK[current] ? incoming : current
}

function readString(value: unknown): string | null {
    return typeof value === "string" && value.trim() ? value.trim() : null
}

function extractEventError(data: Record<string, unknown>): string | null {
    const bounce = data.bounce
    if (bounce && typeof bounce === "object") {
        const record = bounce as Record<string, unknown>
        const message = readString(record.message)
        if (message) return message
    }
    const failed = data.failed
    if (failed && typeof failed === "object") {
        const record = failed as Record<string, unknown>
        const reason = readString(record.reason) ?? readString(record.message)
        if (reason) return reason
    }
    const error = data.error
    if (error && typeof error === "object") {
        const record = error as Record<string, unknown>
        const message = readString(record.message)
        if (message) return message
    }
    return readString(data.reason) ?? readString(data.error)
}

export interface ParsedResendWebhookEvent {
    eventType: string
    providerMessageId: string
    occurredAt: Date
    error: string | null
}

export function parseResendWebhookEvent(
    payload: unknown
): ParsedResendWebhookEvent | null {
    if (!payload || typeof payload !== "object") return null
    const root = payload as Record<string, unknown>
    const eventType = readString(root.type)
    const data =
        root.data && typeof root.data === "object"
            ? (root.data as Record<string, unknown>)
            : null
    if (!eventType || !data) return null

    const idCandidate = data.email_id ?? data.id
    const providerMessageId = readString(idCandidate)
    if (!providerMessageId) return null

    const createdAtRaw = readString(root.created_at) ?? readString(data.created_at)
    const parsedDate = createdAtRaw ? new Date(createdAtRaw) : new Date()
    const occurredAt = Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate

    return {
        eventType,
        providerMessageId,
        occurredAt,
        error: extractEventError(data),
    }
}
