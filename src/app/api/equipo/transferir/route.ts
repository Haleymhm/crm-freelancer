import { NextRequest, NextResponse } from "next/server"
import { isSameOrigin } from "@/lib/http/same-origin"
import { getClientIp, readJsonBody } from "@/lib/http/request"
import { teamLimiter } from "@/lib/rate-limit"
import { transferOwnershipSchema } from "@/lib/validations/workspace"
import { getWorkspaceActor } from "@/lib/workspaces/guards"
import { transferOwnership } from "@/lib/workspaces/invitations"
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

        const { success } = await teamLimiter.limit(`team:${actor.userId}`)
        if (!success) {
            return workspaceJsonError("Demasiadas solicitudes. Intenta más tarde.", 429)
        }

        const body = await readJsonBody(request)
        if (!body.ok) return body.response

        const parsed = transferOwnershipSchema.safeParse(body.data)
        if (!parsed.success) {
            return NextResponse.json(
                { error: "Datos inválidos", details: parsed.error.flatten() },
                { status: 400, headers: workspaceNoStoreHeaders }
            )
        }

        const result = await transferOwnership({
            actor,
            membershipId: parsed.data.membershipId,
            ip: getClientIp(request),
        })
        if (!result.ok) return serviceFailureResponse(result)

        return NextResponse.json({ ok: true }, { headers: workspaceNoStoreHeaders })
    } catch (error) {
        console.error("ownership_transfer_failed", error)
        return workspaceJsonError("No se pudo transferir la propiedad", 500)
    }
}
