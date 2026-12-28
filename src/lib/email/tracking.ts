import "server-only"
import type { EmailSendStatus, Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { sendEmailWithResult } from "./core"
import { isAuthEmailKind } from "./kinds"
import {
    mapResendEventToStatus,
    mergeEmailSendStatus,
} from "./resend-webhook"
import type {
    EmailTransportName,
    ResolvedEmailSettings,
    SendEmailInput,
} from "./types"
import {
    getActiveWorkspaceEmailConfigId,
    markWorkspaceEmailConfigError,
    resolveEmailSettingsForSend,
} from "./workspace-config"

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

function providerForSettings(settings: ResolvedEmailSettings): EmailTransportName {
    return settings.transport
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

    let settings: ResolvedEmailSettings
    try {
        settings = await resolveEmailSettingsForSend({
            workspaceId: input.workspaceId,
            kind: input.kind,
        })
    } catch (error) {
        const message = summarizeError(error)
        let configSource: "PLATFORM" | "WORKSPACE" = "PLATFORM"
        const configId =
            !isAuthEmailKind(input.kind) && input.workspaceId
                ? await getActiveWorkspaceEmailConfigId(input.workspaceId).catch(
                      () => null
                  )
                : null
        if (configId) {
            configSource = "WORKSPACE"
            await markWorkspaceEmailConfigError(configId, message)
        }
        if (emailSendId) {
            await prisma.emailSend
                .update({
                    where: { id: emailSendId },
                    data: {
                        recipient: input.to,
                        subject: input.subject,
                        status: "FAILED",
                        error: message,
                        configSource,
                        emailConfigId: configId,
                    },
                })
                .catch((updateError) => {
                    console.error("email_tracking_update_failed", {
                        emailSendId,
                        error: summarizeError(updateError),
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
                        status: "FAILED",
                        error: message,
                        configSource,
                        emailConfigId: configId,
                    },
                    select: { id: true },
                })
                emailSendId = row.id
            } catch (createError) {
                console.error("email_tracking_create_failed", {
                    kind: input.kind,
                    error: summarizeError(createError),
                })
            }
        }
        throw error
    }

    const finalInput: SendEmailInput = {
        ...input,
        replyTo: settings.replyTo ?? input.replyTo,
    }

    if (emailSendId) {
        await prisma.emailSend
            .update({
                where: { id: emailSendId },
                data: {
                    recipient: input.to,
                    subject: input.subject,
                    configSource: settings.source,
                    emailConfigId: settings.configId,
                    fromEmail: settings.fromEmail,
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
                    configSource: settings.source,
                    emailConfigId: settings.configId,
                    fromEmail: settings.fromEmail,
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
        const result = await sendEmailWithResult(finalInput, settings)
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
                        configSource: settings.source,
                        emailConfigId: settings.configId,
                        fromEmail: settings.fromEmail,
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
        const message = summarizeError(error)
        if (settings.source === "WORKSPACE" && settings.configId) {
            await markWorkspaceEmailConfigError(settings.configId, message)
        }
        if (emailSendId) {
            await prisma.emailSend
                .update({
                    where: { id: emailSendId },
                    data: {
                        status: "FAILED",
                        provider: providerForSettings(settings),
                        error: message,
                        configSource: settings.source,
                        emailConfigId: settings.configId,
                        fromEmail: settings.fromEmail,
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
    configSource?: "PLATFORM" | "WORKSPACE"
    emailConfigId?: string
    workspaceId?: string
}

/**
 * Aplica un evento de entrega del proveedor al registro correspondiente.
 * Es idempotente: un messageId desconocido o un evento repetido no rompe el
 * webhook ni el flujo principal. El filtro opcional por configuración impide
 * que un webhook actualice envíos de otro tenant.
 */
export async function applyEmailDeliveryEvent(
    input: EmailDeliveryEventInput
): Promise<{ matched: boolean; status?: EmailSendStatus }> {
    const incoming = mapResendEventToStatus(input.eventType)
    if (!incoming) return { matched: false }

    const row = await prisma.emailSend.findUnique({
        where: { providerMessageId: input.providerMessageId },
        select: {
            id: true,
            status: true,
            configSource: true,
            emailConfigId: true,
            workspaceId: true,
        },
    })
    if (!row) return { matched: false }

    const rowConfigSource = row.configSource ?? "PLATFORM"
    if (input.configSource && rowConfigSource !== input.configSource) {
        return { matched: false }
    }
    if (input.emailConfigId && row.emailConfigId !== input.emailConfigId) {
        return { matched: false }
    }
    if (input.workspaceId && row.workspaceId !== input.workspaceId) {
        return { matched: false }
    }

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
