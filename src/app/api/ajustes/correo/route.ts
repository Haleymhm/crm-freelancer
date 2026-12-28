import { NextRequest, NextResponse } from "next/server"
import { isSameOrigin } from "@/lib/http/same-origin"
import { getClientIp, readJsonBody } from "@/lib/http/request"
import { workspaceEmailConfigLimiter } from "@/lib/rate-limit"
import { workspaceEmailConfigSchema } from "@/lib/validations/workspace-email"
import { getWorkspaceActor, actorCan } from "@/lib/workspaces/guards"
import { recordWorkspaceAudit, WORKSPACE_AUDIT_ACTIONS } from "@/lib/workspaces/audit"
import { workspaceJsonError as jsonError, workspaceNoStoreHeaders } from "@/lib/workspaces/http"
import {
    EmailConfigEncryptionError,
    getWorkspaceEmailConfigView,
    removeWorkspaceEmailConfig,
    upsertWorkspaceEmailConfig,
    WorkspaceEmailConfigValidationError,
} from "@/lib/email"

export const runtime = "nodejs"

function forbiddenForMember() {
    return jsonError("Solo propietarios y administradores pueden gestionar el correo.", 403)
}

export async function GET() {
    try {
        const actor = await getWorkspaceActor()
        if (!actor) return jsonError("No autorizado", 401)
        if (!actorCan(actor, "emailConfig.manage")) return forbiddenForMember()

        const view = await getWorkspaceEmailConfigView(actor.workspaceId)
        return NextResponse.json(view, { headers: workspaceNoStoreHeaders })
    } catch (error) {
        console.error("workspace_email_config_get_failed", error)
        return jsonError("No se pudo cargar la configuración de correo", 500)
    }
}

export async function PUT(request: NextRequest) {
    try {
        if (!isSameOrigin(request)) {
            return jsonError("Origen no permitido", 403)
        }
        const actor = await getWorkspaceActor()
        if (!actor) return jsonError("No autorizado", 401)
        if (!actorCan(actor, "emailConfig.manage")) return forbiddenForMember()
        if (actor.impersonating) {
            return jsonError("No se puede modificar la configuración durante una impersonación.", 403)
        }

        const { success } = await workspaceEmailConfigLimiter.limit(
            `email-config:${actor.workspaceId}:${actor.userId}`
        )
        if (!success) {
            return jsonError("Demasiadas solicitudes. Intenta más tarde.", 429)
        }

        const body = await readJsonBody(request)
        if (!body.ok) return body.response

        const parsed = workspaceEmailConfigSchema.safeParse(body.data)
        if (!parsed.success) {
            return NextResponse.json(
                { error: "Datos inválidos", details: parsed.error.flatten() },
                { status: 400, headers: workspaceNoStoreHeaders }
            )
        }

        const view = await upsertWorkspaceEmailConfig({
            workspaceId: actor.workspaceId,
            actorId: actor.userId,
            input: parsed.data,
        })

        const input = parsed.data
        const secretRotated =
            (input.provider === "RESEND" && Boolean(input.apiKey?.trim())) ||
            (input.provider === "GMAIL_SMTP" &&
                Boolean(input.appPassword?.replace(/\s+/g, ""))) ||
            (input.provider === "SMTP" && Boolean(input.password?.trim()))
        const webhookSecretRotated =
            input.provider === "RESEND" && Boolean(input.webhookSecret?.trim())

        await recordWorkspaceAudit({
            workspaceId: actor.workspaceId,
            actorId: actor.userId,
            actorEmail: actor.email,
            action: WORKSPACE_AUDIT_ACTIONS.EMAIL_CONFIG_UPDATED,
            metadata: {
                provider: input.provider,
                fromEmail: input.fromEmail.trim().toLowerCase(),
                secretRotated,
                webhookSecretRotated,
                hasWebhookSecret: Boolean(view.config?.hasResendWebhookSecret),
            },
            ip: getClientIp(request),
        })

        return NextResponse.json(view, { headers: workspaceNoStoreHeaders })
    } catch (error) {
        if (error instanceof EmailConfigEncryptionError) {
            return jsonError(error.message, 503)
        }
        if (error instanceof WorkspaceEmailConfigValidationError) {
            return jsonError(error.message, 400)
        }
        console.error("workspace_email_config_put_failed", error)
        return jsonError("No se pudo guardar la configuración de correo", 500)
    }
}

export async function DELETE(request: NextRequest) {
    try {
        if (!isSameOrigin(request)) {
            return jsonError("Origen no permitido", 403)
        }
        const actor = await getWorkspaceActor()
        if (!actor) return jsonError("No autorizado", 401)
        if (!actorCan(actor, "emailConfig.manage")) return forbiddenForMember()
        if (actor.impersonating) {
            return jsonError("No se puede modificar la configuración durante una impersonación.", 403)
        }

        const { success } = await workspaceEmailConfigLimiter.limit(
            `email-config:${actor.workspaceId}:${actor.userId}`
        )
        if (!success) {
            return jsonError("Demasiadas solicitudes. Intenta más tarde.", 429)
        }

        const result = await removeWorkspaceEmailConfig(actor.workspaceId)
        if (result.removed) {
            await recordWorkspaceAudit({
                workspaceId: actor.workspaceId,
                actorId: actor.userId,
                actorEmail: actor.email,
                action: WORKSPACE_AUDIT_ACTIONS.EMAIL_CONFIG_REMOVED,
                metadata: { provider: result.provider },
                ip: getClientIp(request),
            })
        }

        const view = await getWorkspaceEmailConfigView(actor.workspaceId)
        return NextResponse.json(view, { headers: workspaceNoStoreHeaders })
    } catch (error) {
        console.error("workspace_email_config_delete_failed", error)
        return jsonError("No se pudo eliminar la configuración de correo", 500)
    }
}
