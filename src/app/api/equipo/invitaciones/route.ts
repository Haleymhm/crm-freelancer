import { NextRequest, NextResponse } from "next/server"
import { isSameOrigin } from "@/lib/http/same-origin"
import { getClientIp, readJsonBody } from "@/lib/http/request"
import { invitationLimiter } from "@/lib/rate-limit"
import { inviteMemberSchema } from "@/lib/validations/workspace"
import { getWorkspaceActor } from "@/lib/workspaces/guards"
import { createInvitation } from "@/lib/workspaces/invitations"
import {
    serviceFailureResponse,
    workspaceJsonError,
    workspaceNoStoreHeaders,
} from "@/lib/workspaces/http"

export async function POST(request: NextRequest) {
    try {
        if (!isSameOrigin(request)) {
            return workspaceJsonError("Origen no permitido", 403)
        }

        const actor = await getWorkspaceActor()
        if (!actor) {
            return workspaceJsonError("No autorizado", 401)
        }

        const { success } = await invitationLimiter.limit(`invite:${actor.userId}`)
        if (!success) {
            return workspaceJsonError("Demasiadas solicitudes. Intenta más tarde.", 429)
        }

        const body = await readJsonBody(request)
        if (!body.ok) return body.response

        const parsed = inviteMemberSchema.safeParse(body.data)
        if (!parsed.success) {
            return NextResponse.json(
                { error: "Datos inválidos", details: parsed.error.flatten() },
                { status: 400, headers: workspaceNoStoreHeaders }
            )
        }

        const result = await createInvitation({
            actor,
            email: parsed.data.email,
            role: parsed.data.role,
            ip: getClientIp(request),
        })

        if (!result.ok) return serviceFailureResponse(result)

        return NextResponse.json(result.data, {
            status: 201,
            headers: workspaceNoStoreHeaders,
        })
    } catch (error) {
        console.error("invitation_create_failed", error)
        return workspaceJsonError("No se pudo crear la invitación", 500)
    }
}
