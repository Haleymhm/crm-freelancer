import { NextRequest, NextResponse } from "next/server"
import {
    applyEmailDeliveryEvent,
    parseResendWebhookEvent,
    verifyResendWebhookSignature,
} from "@/lib/email"

export const runtime = "nodejs"

const noStoreHeaders = { "Cache-Control": "no-store, max-age=0" }

/**
 * Webhook de Resend para entregas, rebotes y quejas. Verifica la firma Svix
 * sobre el cuerpo crudo y actualiza el estado en email_sends. Un messageId
 * desconocido o un evento repetido se confirman con 200 para no romper el
 * flujo ni provocar reintentos innecesarios.
 */
export async function POST(request: NextRequest) {
    const secret = process.env.RESEND_WEBHOOK_SECRET?.trim()
    if (!secret) {
        return NextResponse.json(
            { error: "Webhook de correo no configurado" },
            { status: 503, headers: noStoreHeaders }
        )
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
    if (!event) {
        return NextResponse.json(
            { received: true, ignored: true },
            { headers: noStoreHeaders }
        )
    }

    try {
        const result = await applyEmailDeliveryEvent({
            providerMessageId: event.providerMessageId,
            eventType: event.eventType,
            occurredAt: event.occurredAt,
            error: event.error,
            configSource: "PLATFORM",
        })
        return NextResponse.json(
            { received: true, ...result },
            { headers: noStoreHeaders }
        )
    } catch (error) {
        console.error("email_webhook_failed", {
            eventType: event.eventType,
            code: (error as { code?: string })?.code,
        })
        return NextResponse.json(
            { error: "No se pudo procesar el evento" },
            { status: 500, headers: noStoreHeaders }
        )
    }
}
