import { NextRequest, NextResponse } from "next/server"
import { isSameOrigin } from "@/lib/http/same-origin"
import { getClientIp, readJsonBody } from "@/lib/http/request"
import { teamLimiter } from "@/lib/rate-limit"
import { invitationActionSchema } from "@/lib/validations/workspace"
import { getWorkspaceActor } from "@/lib/workspaces/guards"
import { resendInvitation, revokeInvitation } from "@/lib/workspaces/invitations"
import {
    serviceFailureResponse,
    workspaceJsonError,
    workspaceNoStoreHeaders,
} from "@/lib/workspaces/http"

export async function POST(
    request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        if (!isSameOrigin(request)) {
            return workspaceJsonError("Origen no permitido", 403)
        }

        const actor = await getWorkspaceActor()
        if (!actor) {
            return workspaceJsonError("No autorizado", 401)
        }

        const { success } = await teamLimiter.limit(`team:${actor.userId}`)
        if (!success) {
            return workspaceJsonError("Demasiadas solicitudes. Intenta más tarde.", 429)
        }

        const body = await readJsonBody(request)
        if (!body.ok) return body.response

        const parsed = invitationActionSchema.safeParse(body.data)
        if (!parsed.success) {
            return NextResponse.json(
                { error: "Acción inválida", details: parsed.error.flatten() },
                { status: 400, headers: workspaceNoStoreHeaders }
            )
        }

        const { id } = await params
        const ip = getClientIp(request)

        if (parsed.data.action === "REENVIAR") {
            const result = await resendInvitation({ actor, invitationId: id, ip })
            if (!result.ok) return serviceFailureResponse(result)
            return NextResponse.json(
                { ok: true, ...(result.data ?? {}) },
                { headers: workspaceNoStoreHeaders }
            )
        }

        const result = await revokeInvitation({ actor, invitationId: id, ip })
        if (!result.ok) return serviceFailureResponse(result)
        return NextResponse.json({ ok: true }, { headers: workspaceNoStoreHeaders })
    } catch (error) {
        console.error("invitation_action_failed", error)
        return workspaceJsonError("No se pudo completar la acción", 500)
    }
}
