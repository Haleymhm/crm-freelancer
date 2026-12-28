import { NextRequest, NextResponse } from "next/server"
import { isSameOrigin } from "@/lib/http/same-origin"
import { getClientIp } from "@/lib/http/request"
import { workspaceEmailTestLimiter } from "@/lib/rate-limit"
import { getWorkspaceActor, actorCan } from "@/lib/workspaces/guards"
import { recordWorkspaceAudit, WORKSPACE_AUDIT_ACTIONS } from "@/lib/workspaces/audit"
import { workspaceJsonError as jsonError, workspaceNoStoreHeaders } from "@/lib/workspaces/http"
import {
    EmailConfigurationError,
    EmailDeliveryError,
    getActiveWorkspaceEmailConfigId,
    markWorkspaceEmailConfigError,
    markWorkspaceEmailConfigVerified,
    resolveEmailSettingsForSend,
    sendTrackedEmail,
    verifyEmailConnection,
} from "@/lib/email"
import { renderTestEmail } from "@/lib/email-templates"
import {
    consumeEmailQuota,
    emailQuotaErrorMessage,
} from "@/lib/antiabuse/email-quota"
import { limitReachedResponse } from "@/lib/billing/http"

export const runtime = "nodejs"

export async function POST(request: NextRequest) {
    try {
        if (!isSameOrigin(request)) {
            return jsonError("Origen no permitido", 403)
        }
        const actor = await getWorkspaceActor()
        if (!actor) return jsonError("No autorizado", 401)
        if (!actorCan(actor, "emailConfig.manage")) {
            return jsonError("Solo propietarios y administradores pueden probar el correo.", 403)
        }
        if (actor.impersonating) {
            return jsonError("No se puede probar la configuración durante una impersonación.", 403)
        }
        if (!actor.email) return jsonError("No autorizado", 401)

        const { success } = await workspaceEmailTestLimiter.limit(
            `email-config-test:${actor.workspaceId}:${actor.userId}`
        )
        if (!success) {
            return jsonError("Alcanzaste el límite de pruebas por hora.", 429)
        }

        const metadataBase = {
            workspaceId: actor.workspaceId,
            actorId: actor.userId,
            actorEmail: actor.email,
            ip: getClientIp(request),
        }

        const settings = await resolveEmailSettingsForSend({
            workspaceId: actor.workspaceId,
            kind: "test",
        }).catch(async (error) => {
            const message =
                error instanceof Error ? error.message : "Configuración de correo inválida."
            const configId = await getActiveWorkspaceEmailConfigId(
                actor.workspaceId
            ).catch(() => null)
            if (configId) await markWorkspaceEmailConfigError(configId, message)
            await recordWorkspaceAudit({
                ...metadataBase,
                action: WORKSPACE_AUDIT_ACTIONS.EMAIL_CONFIG_TESTED,
                metadata: { success: false, result: "CONFIG_ERROR" },
            })
            throw error
        })

        try {
            await verifyEmailConnection(settings)
        } catch (error) {
            const message =
                error instanceof Error ? error.message : "No se pudo verificar el correo."
            if (settings.configId) {
                await markWorkspaceEmailConfigError(settings.configId, message)
            }
            await recordWorkspaceAudit({
                ...metadataBase,
                action: WORKSPACE_AUDIT_ACTIONS.EMAIL_CONFIG_TESTED,
                metadata: {
                    success: false,
                    result: "VERIFY_FAILED",
                    provider: settings.transport,
                    source: settings.source,
                },
            })
            throw error
        }

        const quota = await consumeEmailQuota(
            actor.userId,
            "test",
            actor.email,
            actor.workspaceId
        )
        if (!quota.allowed) {
            if (quota.reason === "PLAN_LIMIT") {
                return limitReachedResponse(quota.evaluation)
            }
            return jsonError(emailQuotaErrorMessage(quota), 429)
        }

        const rendered = renderTestEmail()
        try {
            const { messageId } = await sendTrackedEmail({
                userId: actor.userId,
                workspaceId: actor.workspaceId,
                kind: "test",
                emailSendId: quota.emailSendId,
                to: actor.email,
                subject: rendered.subject,
                html: rendered.html,
                text: rendered.text,
                replyTo: actor.email,
            })
            if (settings.source === "WORKSPACE" && settings.configId) {
                await markWorkspaceEmailConfigVerified(settings.configId)
            }
            await recordWorkspaceAudit({
                ...metadataBase,
                action: WORKSPACE_AUDIT_ACTIONS.EMAIL_CONFIG_TESTED,
                metadata: {
                    success: true,
                    result: "SENT",
                    provider: settings.transport,
                    source: settings.source,
                    fromEmail: settings.fromEmail,
                },
            })
            return NextResponse.json(
                { ok: true, messageId },
                { headers: workspaceNoStoreHeaders }
            )
        } catch (error) {
            const message =
                error instanceof Error ? error.message : "No se pudo enviar el correo de prueba."
            if (settings.source === "WORKSPACE" && settings.configId) {
                await markWorkspaceEmailConfigError(settings.configId, message)
            }
            await recordWorkspaceAudit({
                ...metadataBase,
                action: WORKSPACE_AUDIT_ACTIONS.EMAIL_CONFIG_TESTED,
                metadata: {
                    success: false,
                    result: "SEND_FAILED",
                    provider: settings.transport,
                    source: settings.source,
                },
            })
            throw error
        }
    } catch (error) {
        if (error instanceof EmailConfigurationError) {
            return jsonError(error.message, 503)
        }
        if (error instanceof EmailDeliveryError) {
            return jsonError(error.message, 502)
        }
        console.error("workspace_email_config_test_failed", error)
        return jsonError("No se pudo enviar el correo de prueba", 500)
    }
}
