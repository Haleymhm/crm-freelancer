import { NextRequest, NextResponse } from "next/server"
import { isSameOrigin } from "@/lib/http/same-origin"
import { getClientIp, readJsonBody } from "@/lib/http/request"
import { teamLimiter } from "@/lib/rate-limit"
import { changeMemberRoleSchema } from "@/lib/validations/workspace"
import { getWorkspaceActor } from "@/lib/workspaces/guards"
import { changeMemberRole, removeMember } from "@/lib/workspaces/invitations"
import {
    serviceFailureResponse,
    workspaceJsonError,
    workspaceNoStoreHeaders,
} from "@/lib/workspaces/http"

export async function PATCH(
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

        const parsed = changeMemberRoleSchema.safeParse(body.data)
        if (!parsed.success) {
            return NextResponse.json(
                { error: "Datos inválidos", details: parsed.error.flatten() },
                { status: 400, headers: workspaceNoStoreHeaders }
            )
        }

        const { id } = await params
        const result = await changeMemberRole({
            actor,
            membershipId: id,
            role: parsed.data.role,
            ip: getClientIp(request),
        })
        if (!result.ok) return serviceFailureResponse(result)

        return NextResponse.json({ ok: true }, { headers: workspaceNoStoreHeaders })
    } catch (error) {
        console.error("member_role_change_failed", error)
        return workspaceJsonError("No se pudo cambiar el rol", 500)
    }
}

export async function DELETE(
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

        const { id } = await params
        const result = await removeMember({
            actor,
            membershipId: id,
            ip: getClientIp(request),
        })
        if (!result.ok) return serviceFailureResponse(result)

        return NextResponse.json({ ok: true }, { headers: workspaceNoStoreHeaders })
    } catch (error) {
        console.error("member_removal_failed", error)
        return workspaceJsonError("No se pudo expulsar al miembro", 500)
    }
}
