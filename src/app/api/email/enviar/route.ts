import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { isSameOrigin } from "@/lib/http/same-origin"
import { readJsonBody } from "@/lib/http/request"
import { emailManualLimiter } from "@/lib/rate-limit"
import { manualEmailSchema } from "@/lib/validations/email"
import {
    EmailConfigurationError,
    EmailDeliveryError,
    getBusinessEmailAccess,
    sendTrackedEmail,
} from "@/lib/email"
import { renderManualEmail } from "@/lib/email-templates"
import {
    consumeEmailQuota,
    emailQuotaErrorMessage,
} from "@/lib/antiabuse/email-quota"
import { interactionSelect } from "@/lib/data/interactions"
import { serializeInteraction } from "@/lib/data/serializers"
import { resolveTenantScope } from "@/lib/workspaces/context"
import { tenantFilter } from "@/lib/workspaces/scope"
import { limitReachedResponse } from "@/lib/billing/http"

export const runtime = "nodejs"

export async function POST(request: NextRequest) {
    try {
        if (!isSameOrigin(request)) {
            return NextResponse.json({ error: "Origen no permitido" }, { status: 403 })
        }

        const session = await auth()
        const scope = await resolveTenantScope(session)
        if (!session?.user?.id || !scope) {
            return NextResponse.json({ error: "No autorizado" }, { status: 401 })
        }

        const emailAccess = await getBusinessEmailAccess({
            workspaceId: scope.workspaceId,
            email: session.user.email,
        })
        if (!emailAccess.configured) {
            return NextResponse.json(
                { error: "El envío de correo no está configurado en el servidor." },
                { status: 503 }
            )
        }
        if (!emailAccess.canSend) {
            return NextResponse.json(
                { error: "Tu cuenta no tiene permiso para enviar correos." },
                { status: 403 }
            )
        }

        const { success } = await emailManualLimiter.limit(`email:manual:${scope.userId}`)
        if (!success) {
            return NextResponse.json(
                { error: "Alcanzaste el límite de correos por hora." },
                { status: 429 }
            )
        }

        const bodyResult = await readJsonBody(request)
        if (!bodyResult.ok) return bodyResult.response

        const parsed = manualEmailSchema.safeParse(bodyResult.data)
        if (!parsed.success) {
            return NextResponse.json(
                { error: "Datos inválidos", details: parsed.error.flatten() },
                { status: 400 }
            )
        }

        const { to, subject, message } = parsed.data
        const rawClientId = parsed.data.clientId
        const rawDealId = parsed.data.dealId

        let clientId: string | null = null
        if (rawClientId && rawClientId !== "none") {
            const client = await prisma.client.findFirst({
                where: { id: rawClientId, ...tenantFilter(scope) },
                select: { id: true },
            })
            if (!client) {
                return NextResponse.json({ error: "Cliente no encontrado" }, { status: 404 })
            }
            clientId = client.id
        }

        let dealId: string | null = null
        if (rawDealId && rawDealId !== "none") {
            const deal = await prisma.deal.findFirst({
                where: { id: rawDealId, ...tenantFilter(scope) },
                select: { id: true },
            })
            if (!deal) {
                return NextResponse.json({ error: "Deal no encontrado" }, { status: 404 })
            }
            dealId = deal.id
        }

        const quota = await consumeEmailQuota(
            scope.userId,
            "manual",
            to,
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

        const rendered = renderManualEmail({
            message,
            senderName: session.user.name,
        })

        const { messageId } = await sendTrackedEmail({
            userId: scope.userId,
            workspaceId: scope.workspaceId,
            kind: "manual",
            emailSendId: quota.emailSendId,
            to,
            subject,
            html: rendered.html,
            text: rendered.text,
            replyTo: session.user.email ?? undefined,
        })

        const interaction = await prisma.interaction.create({
            data: {
                type: "EMAIL",
                subject,
                notes: message,
                clientId,
                dealId,
                userId: scope.userId,
                workspaceId: scope.workspaceId,
                interactionDate: new Date(),
            },
            select: interactionSelect,
        })

        return NextResponse.json(
            { messageId, interaction: serializeInteraction(interaction) },
            { status: 201 }
        )
    } catch (error) {
        if (error instanceof EmailConfigurationError) {
            return NextResponse.json({ error: error.message }, { status: 503 })
        }
        if (error instanceof EmailDeliveryError) {
            return NextResponse.json({ error: error.message }, { status: 502 })
        }
        console.error("email_manual_send_failed", error)
        return NextResponse.json({ error: "No se pudo enviar el correo" }, { status: 500 })
    }
}
