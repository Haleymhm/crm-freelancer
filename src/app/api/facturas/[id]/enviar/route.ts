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
import { renderInvoiceEmail } from "@/lib/email-templates"
import { renderInvoicePdf } from "@/lib/pdf"
import {
    consumeEmailQuota,
    emailQuotaErrorMessage,
} from "@/lib/antiabuse/email-quota"
import { invoiceSelect } from "@/lib/data/invoices"
import { serializeInvoice, serializeLineItems } from "@/lib/data/serializers"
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

        const { success } = await emailDocumentLimiter.limit(`email:invoice:${userId}`)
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
        const invoice = await prisma.invoice.findFirst({
            where: { id, ...tenantFilter(scope) },
            select: {
                id: true,
                status: true,
                invoiceNumber: true,
                items: true,
                subtotal: true,
                tax: true,
                taxRate: true,
                total: true,
                dueDate: true,
                paidAt: true,
                notes: true,
                createdAt: true,
                deal: {
                    select: {
                        id: true,
                        title: true,
                        client: {
                            select: { id: true, name: true, type: true, email: true },
                        },
                    },
                },
            },
        })

        if (!invoice) {
            return NextResponse.json({ error: "Factura no encontrada" }, { status: 404 })
        }

        if (invoice.status === "CANCELADA") {
            return NextResponse.json(
                { error: "No se puede enviar una factura cancelada." },
                { status: 409 }
            )
        }

        const rawRecipient = parsed.data.to?.trim() || invoice.deal.client?.email?.trim() || ""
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
            "invoice",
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
        const clientName = invoice.deal.client?.name ?? "cliente"
        const rendered = renderInvoiceEmail({
            clientName,
            dealTitle: invoice.deal.title,
            invoiceNumber: invoice.invoiceNumber,
            total: Number(invoice.total),
            dueDate: invoice.dueDate,
            message,
            senderName: session.user.name,
        })
        const subject = parsed.data.subject?.trim() || rendered.subject

        const pdf = await renderInvoicePdf({
            invoiceNumber: invoice.invoiceNumber,
            items: serializeLineItems(invoice.items),
            subtotal: Number(invoice.subtotal),
            tax: Number(invoice.tax),
            taxRate: Number(invoice.taxRate),
            total: Number(invoice.total),
            dueDate: invoice.dueDate,
            paidAt: invoice.paidAt,
            createdAt: invoice.createdAt,
            notes: invoice.notes,
            status: invoice.status,
            deal: {
                title: invoice.deal.title,
                client: invoice.deal.client
                    ? {
                          name: invoice.deal.client.name,
                          type: invoice.deal.client.type,
                      }
                    : null,
            },
        })

        const { messageId } = await sendTrackedEmail({
            userId,
            workspaceId: scope.workspaceId,
            kind: "invoice",
            emailSendId: quota.emailSendId,
            to: recipient.data,
            subject,
            html: rendered.html,
            text: rendered.text,
            replyTo: session.user.email ?? undefined,
            attachments: [
                {
                    filename: `${invoice.invoiceNumber}.pdf`,
                    content: pdf,
                    contentType: "application/pdf",
                },
            ],
        })

        const now = new Date()
        try {
            const updated = await prisma.$transaction(async (tx) => {
                const updatedInvoice = await tx.invoice.update({
                    where: { id: invoice.id },
                    data: { sentAt: now },
                    select: invoiceSelect,
                })

                await tx.interaction.create({
                    data: {
                        type: "EMAIL",
                        subject,
                        notes: message,
                        clientId: invoice.deal.client?.id ?? null,
                        dealId: invoice.deal.id,
                        userId,
                        workspaceId: scope.workspaceId,
                        interactionDate: now,
                    },
                })

                return updatedInvoice
            })

            return NextResponse.json({
                invoice: serializeInvoice(updated),
                messageId,
            })
        } catch (error) {
            console.error("invoice_send_persist_failed", error)
            return NextResponse.json(
                {
                    error:
                        "El correo se envió, pero no se pudo guardar el envío de la factura.",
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
        console.error("invoice_send_failed", error)
        return NextResponse.json({ error: "No se pudo enviar la factura" }, { status: 500 })
    }
}
