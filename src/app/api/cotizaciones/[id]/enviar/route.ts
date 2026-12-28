import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { isSameOrigin } from "@/lib/http/same-origin"
import { readJsonBody } from "@/lib/http/request"
import { emailDocumentLimiter } from "@/lib/rate-limit"
import { documentEmailSchema, emailRecipientSchema } from "@/lib/validations/email"
import {
    EmailConfigurationError,
    EmailDeliveryError,
    getBusinessEmailAccess,
    sendTrackedEmail,
} from "@/lib/email"
import { renderQuoteEmail } from "@/lib/email-templates"
import { renderQuotePdf } from "@/lib/pdf"
import {
    consumeEmailQuota,
    emailQuotaErrorMessage,
} from "@/lib/antiabuse/email-quota"
import { quoteSelect } from "@/lib/data/quotes"
import { serializeQuote, serializeLineItems } from "@/lib/data/serializers"
import { syncDealStageForQuote } from "@/lib/quotes/transitions"
import type { QuoteStatus } from "@prisma/client"
import { resolveTenantScope } from "@/lib/workspaces/context"
import { tenantFilter } from "@/lib/workspaces/scope"
import { limitReachedResponse } from "@/lib/billing/http"

export const runtime = "nodejs"

export async function POST(
    request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        if (!isSameOrigin(request)) {
            return NextResponse.json({ error: "Origen no permitido" }, { status: 403 })
        }

        const session = await auth()
        const scope = await resolveTenantScope(session)
        if (!session?.user?.id || !scope) {
            return NextResponse.json({ error: "No autorizado" }, { status: 401 })
        }
        const userId = scope.userId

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

        const { success } = await emailDocumentLimiter.limit(`email:quote:${userId}`)
        if (!success) {
            return NextResponse.json(
                { error: "Alcanzaste el límite de envíos por hora." },
                { status: 429 }
            )
        }

        const bodyResult = await readJsonBody(request)
        if (!bodyResult.ok) return bodyResult.response

        const parsed = documentEmailSchema.safeParse(bodyResult.data ?? {})
        if (!parsed.success) {
            return NextResponse.json(
                { error: "Datos inválidos", details: parsed.error.flatten() },
                { status: 400 }
            )
        }

        const { id } = await params
        const quote = await prisma.quote.findFirst({
            where: { id, ...tenantFilter(scope) },
            select: {
                id: true,
                status: true,
                quoteNumber: true,
                items: true,
                subtotal: true,
                tax: true,
                taxRate: true,
                total: true,
                validUntil: true,
                notes: true,
                createdAt: true,
                deal: {
                    select: {
                        id: true,
                        title: true,
                        stage: true,
                        client: {
                            select: { id: true, name: true, type: true, email: true },
                        },
                    },
                },
            },
        })

        if (!quote) {
            return NextResponse.json({ error: "Cotización no encontrada" }, { status: 404 })
        }

        const allowedStatuses: QuoteStatus[] = ["BORRADOR", "ENVIADA"]
        if (!allowedStatuses.includes(quote.status)) {
            return NextResponse.json(
                { error: "Solo se pueden enviar cotizaciones en borrador o ya enviadas." },
                { status: 409 }
            )
        }

        const rawRecipient = parsed.data.to?.trim() || quote.deal.client?.email?.trim() || ""
        const recipient = emailRecipientSchema.safeParse(rawRecipient)
        if (!recipient.success) {
            return NextResponse.json(
                {
                    error:
                        "El cliente no tiene un correo válido. Indica un destinatario manualmente.",
                },
                { status: 400 }
            )
        }

        const quota = await consumeEmailQuota(
            userId,
            "quote",
            recipient.data,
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

        const message = parsed.data.message?.trim() || null
        const clientName = quote.deal.client?.name ?? "cliente"
        const rendered = renderQuoteEmail({
            clientName,
            dealTitle: quote.deal.title,
            quoteNumber: quote.quoteNumber,
            total: Number(quote.total),
            validUntil: quote.validUntil,
            message,
            senderName: session.user.name,
        })
        const subject = parsed.data.subject?.trim() || rendered.subject

        const pdf = await renderQuotePdf({
            quoteNumber: quote.quoteNumber,
            items: serializeLineItems(quote.items),
            subtotal: Number(quote.subtotal),
            tax: Number(quote.tax),
            total: Number(quote.total),
            validUntil: quote.validUntil?.toISOString() ?? null,
            notes: quote.notes,
            createdAt: quote.createdAt.toISOString(),
            deal: {
                title: quote.deal.title,
                client: quote.deal.client
                    ? {
                          name: quote.deal.client.name,
                          type: quote.deal.client.type,
                      }
                    : null,
            },
        })

        const { messageId } = await sendTrackedEmail({
            userId,
            workspaceId: scope.workspaceId,
            kind: "quote",
            emailSendId: quota.emailSendId,
            to: recipient.data,
            subject,
            html: rendered.html,
            text: rendered.text,
            replyTo: session.user.email ?? undefined,
            attachments: [
                {
                    filename: `${quote.quoteNumber}.pdf`,
                    content: pdf,
                    contentType: "application/pdf",
                },
            ],
        })

        const now = new Date()
        try {
            const updated = await prisma.$transaction(async (tx) => {
                const updatedQuote = await tx.quote.update({
                    where: { id: quote.id },
                    data: { status: "ENVIADA", sentAt: now },
                    select: quoteSelect,
                })

                const sync = syncDealStageForQuote("ENVIADA", quote.deal.stage, now)
                if (sync) {
                    await tx.deal.update({
                        where: { id: quote.deal.id },
                        data: { stage: sync.stage, closedAt: sync.closedAt },
                    })
                }

                await tx.interaction.create({
                    data: {
                        type: "EMAIL",
                        subject,
                        notes: message,
                        clientId: quote.deal.client?.id ?? null,
                        dealId: quote.deal.id,
                        userId,
                        workspaceId: scope.workspaceId,
                        interactionDate: now,
                    },
                })

                return updatedQuote
            })

            return NextResponse.json({
                quote: serializeQuote(updated),
                messageId,
            })
        } catch (error) {
            console.error("quote_send_persist_failed", error)
            return NextResponse.json(
                {
                    error:
                        "El correo se envió, pero no se pudo actualizar la cotización. Revisa la lista.",
                    messageId,
                },
                { status: 500 }
            )
        }
    } catch (error) {
        if (error instanceof EmailConfigurationError) {
            return NextResponse.json({ error: error.message }, { status: 503 })
        }
        if (error instanceof EmailDeliveryError) {
            return NextResponse.json({ error: error.message }, { status: 502 })
        }
        console.error("quote_send_failed", error)
        return NextResponse.json({ error: "No se pudo enviar la cotización" }, { status: 500 })
    }
}
