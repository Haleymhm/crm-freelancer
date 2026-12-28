import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { isSameOrigin } from "@/lib/http/same-origin"
import { emailTestLimiter } from "@/lib/rate-limit"
import {
    EmailConfigurationError,
    EmailDeliveryError,
    canSendFromAccount,
    isEmailConfigured,
    sendTrackedEmail,
    verifyEmailConnection,
} from "@/lib/email"
import {
    consumeEmailQuota,
    emailQuotaErrorMessage,
} from "@/lib/antiabuse/email-quota"
import { renderTestEmail } from "@/lib/email-templates"
import { resolveTenantScope } from "@/lib/workspaces/context"
import { limitReachedResponse } from "@/lib/billing/http"

export const runtime = "nodejs"

export async function POST(request: NextRequest) {
    try {
        if (!isSameOrigin(request)) {
            return NextResponse.json({ error: "Origen no permitido" }, { status: 403 })
        }

        const session = await auth()
        const scope = await resolveTenantScope(session)
        if (!session?.user?.id || !session.user.email || !scope) {
            return NextResponse.json({ error: "No autorizado" }, { status: 401 })
        }

        if (!isEmailConfigured()) {
            return NextResponse.json(
                { error: "El envío de correo no está configurado en el servidor." },
                { status: 503 }
            )
        }

        if (!canSendFromAccount(session.user.email)) {
            return NextResponse.json(
                { error: "Tu cuenta no tiene permiso para enviar correos." },
                { status: 403 }
            )
        }

        const { success } = await emailTestLimiter.limit(`email:test:${session.user.id}`)
        if (!success) {
            return NextResponse.json(
                { error: "Alcanzaste el límite de pruebas por hora." },
                { status: 429 }
            )
        }

        // Validar la conexión antes de consumir cupo evita descontar cuota
        // cuando el proveedor está mal configurado.
        await verifyEmailConnection()

        const quota = await consumeEmailQuota(
            session.user.id,
            "test",
            session.user.email,
            scope.workspaceId
        )
        if (!quota.allowed) {
            if (quota.reason === "PLAN_LIMIT") {
                return limitReachedResponse(quota.evaluation)
            }
            return NextResponse.json(
                { error: emailQuotaErrorMessage(quota) },
                { status: 429 }
            )
        }
        const rendered = renderTestEmail()
        const { messageId } = await sendTrackedEmail({
            userId: session.user.id,
            workspaceId: scope.workspaceId,
            kind: "test",
            emailSendId: quota.emailSendId,
            to: session.user.email,
            subject: rendered.subject,
            html: rendered.html,
            text: rendered.text,
            replyTo: session.user.email,
        })

        return NextResponse.json({ ok: true, messageId })
    } catch (error) {
        if (error instanceof EmailConfigurationError) {
            return NextResponse.json({ error: error.message }, { status: 503 })
        }
        if (error instanceof EmailDeliveryError) {
            return NextResponse.json({ error: error.message }, { status: 502 })
        }
        console.error("email_test_failed", error)
        return NextResponse.json({ error: "No se pudo enviar el correo de prueba" }, { status: 500 })
    }
}
