import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { decryptSecret } from "@/lib/email/encryption"
import {
    applyEmailDeliveryEvent,
    parseResendWebhookEvent,
    verifyResendWebhookSignature,
} from "@/lib/email"

export const runtime = "nodejs"

const noStoreHeaders = { "Cache-Control": "no-store, max-age=0" }

function ignored() {
    return NextResponse.json(
        { received: true, ignored: true },
        { headers: noStoreHeaders }
    )
}

/**
 * Webhook de Resend por configuración de workspace. Valida la firma Svix con
 * el secreto cifrado de esa configuración y solo puede actualizar envíos que
 * pertenecen a ella. Configuración desconocida, sin secreto o inhabilitada
 * responde 200 sin filtrar información.
 */
export async function POST(
    request: NextRequest,
    { params }: { params: Promise<{ configId: string }> }
) {
    const { configId } = await params

    const config = await prisma.workspaceEmailConfig
        .findUnique({
            where: { id: configId },
            select: {
                id: true,
                workspaceId: true,
                provider: true,
                enabled: true,
                resendWebhookSecretEncrypted: true,
            },
        })
        .catch(() => null)

    if (
        !config ||
        !config.enabled ||
        config.provider !== "RESEND" ||
        !config.resendWebhookSecretEncrypted
    ) {
        return ignored()
    }

    let secret: string
    try {
        secret = decryptSecret(config.resendWebhookSecretEncrypted)
    } catch {
        console.error("workspace_email_webhook_secret_unavailable", {
            configId: config.id,
        })
        return ignored()
    }

    const payload = await request.text()
    if (payload.length > 1_000_000) {
        return NextResponse.json(
            { error: "Payload demasiado grande" },
            { status: 413, headers: noStoreHeaders }
        )
    }

    const valid = verifyResendWebhookSignature({
        payload,
        headers: request.headers,
        secret,
    })
    if (!valid) {
        return NextResponse.json(
            { error: "Firma inválida" },
            { status: 401, headers: noStoreHeaders }
        )
    }

    let json: unknown
    try {
        json = JSON.parse(payload)
    } catch {
        return NextResponse.json(
            { error: "JSON inválido" },
            { status: 400, headers: noStoreHeaders }
        )
    }

    const event = parseResendWebhookEvent(json)
    if (!event) return ignored()

    try {
        const result = await applyEmailDeliveryEvent({
            providerMessageId: event.providerMessageId,
            eventType: event.eventType,
            occurredAt: event.occurredAt,
            error: event.error,
            configSource: "WORKSPACE",
            emailConfigId: config.id,
            workspaceId: config.workspaceId,
        })
        return NextResponse.json(
            { received: true, ...result },
            { headers: noStoreHeaders }
        )
    } catch (error) {
        console.error("workspace_email_webhook_failed", {
            configId: config.id,
            eventType: event.eventType,
            code: (error as { code?: string })?.code,
        })
        return NextResponse.json(
            { error: "No se pudo procesar el evento" },
            { status: 500, headers: noStoreHeaders }
        )
    }
}
