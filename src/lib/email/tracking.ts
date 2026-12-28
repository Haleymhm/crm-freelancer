import "server-only"
import type { EmailSendStatus, Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { getActiveEmailTransport } from "./config"
import { sendEmailWithResult } from "./core"
import {
    mapResendEventToStatus,
    mergeEmailSendStatus,
} from "./resend-webhook"
import type { EmailTransportName, SendEmailInput } from "./types"

export interface TrackedEmailInput extends SendEmailInput {
    userId: string
    workspaceId?: string | null
    kind: string
    emailSendId?: string | null
}

function summarizeError(error: unknown): string {
    const message = error instanceof Error ? error.message : String(error)
    return message.slice(0, 500)
}

/**
 * Envía un correo y mantiene actualizado su registro en email_sends:
 * PENDING al crear, SENT con providerMessageId al aceptar el proveedor y
 * FAILED si falla. Un fallo al escribir la traza nunca oculta el envío.
 */
export async function sendTrackedEmail(
    input: TrackedEmailInput
): Promise<{ messageId: string; provider: EmailTransportName; emailSendId: string | null }> {
    let emailSendId = input.emailSendId ?? null

    if (emailSendId) {
        await prisma.emailSend
            .update({
                where: { id: emailSendId },
                data: {
                    recipient: input.to,
                    subject: input.subject,
                },
            })
            .catch((error) => {
                console.error("email_tracking_update_failed", {
                    emailSendId,
                    error: summarizeError(error),
                })
            })
    } else {
        try {
            const row = await prisma.emailSend.create({
                data: {
                    userId: input.userId,
                    workspaceId: input.workspaceId ?? null,
                    kind: input.kind,
                    recipient: input.to,
                    subject: input.subject,
                    status: "PENDING",
                },
                select: { id: true },
            })
            emailSendId = row.id
        } catch (error) {
            console.error("email_tracking_create_failed", {
                kind: input.kind,
                error: summarizeError(error),
            })
        }
    }

    try {
        const result = await sendEmailWithResult(input)
        if (emailSendId) {
            await prisma.emailSend
                .update({
                    where: { id: emailSendId },
                    data: {
                        status: "SENT",
                        provider: result.provider,
                        providerMessageId: result.messageId,
                        recipient: input.to,
                        subject: input.subject,
                        error: null,
                    },
                })
                .catch((error) => {
                    console.error("email_tracking_update_failed", {
                        emailSendId,
                        error: summarizeError(error),
                    })
                })
        }
        return { ...result, emailSendId }
    } catch (error) {
        if (emailSendId) {
            await prisma.emailSend
                .update({
                    where: { id: emailSendId },
                    data: {
                        status: "FAILED",
                        provider: getActiveEmailTransport(),
                        error: summarizeError(error),
                    },
                })
                .catch((updateError) => {
                    console.error("email_tracking_update_failed", {
                        emailSendId,
                        error: summarizeError(updateError),
                    })
                })
        }
        throw error
    }
}

export interface EmailDeliveryEventInput {
    providerMessageId: string
    eventType: string
    occurredAt: Date
    error?: string | null
}

/**
 * Aplica un evento de entrega del proveedor al registro correspondiente.
 * Es idempotente: un messageId desconocido o un evento repetido no rompe el
 * webhook ni el flujo principal.
 */
export async function applyEmailDeliveryEvent(
    input: EmailDeliveryEventInput
): Promise<{ matched: boolean; status?: EmailSendStatus }> {
    const incoming = mapResendEventToStatus(input.eventType)
    if (!incoming) return { matched: false }

    const row = await prisma.emailSend.findUnique({
        where: { providerMessageId: input.providerMessageId },
        select: { id: true, status: true },
    })
    if (!row) return { matched: false }

    const nextStatus = mergeEmailSendStatus(row.status, incoming)
    const data: Prisma.EmailSendUpdateInput = {
        status: nextStatus,
        lastEventType: input.eventType,
        lastEventAt: input.occurredAt,
    }

    if (incoming === "DELIVERED") data.deliveredAt = input.occurredAt
    if (incoming === "BOUNCED") data.bouncedAt = input.occurredAt
    if (incoming === "COMPLAINED") data.complainedAt = input.occurredAt
    if (
        input.error &&
        (incoming === "BOUNCED" ||
            incoming === "FAILED" ||
            incoming === "COMPLAINED")
    ) {
        data.error = input.error.slice(0, 500)
    }

    await prisma.emailSend.update({
        where: { id: row.id },
        data,
    })
    return { matched: true, status: nextStatus }
}
