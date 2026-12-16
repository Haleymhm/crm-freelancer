"use server"

import { headers } from "next/headers"
import { revalidatePath } from "next/cache"
import { auth, unstable_update } from "@/lib/auth"
import { acceptInvitation } from "./invitations"

export interface AcceptInvitationActionResult {
    ok: boolean
    error?: string
    workspaceName?: string
}

/**
 * Acepta una invitación desde la página pública. Exige sesión: el trabajo de
 * completar login o registro con el `callbackUrl` ocurre antes de llegar aquí.
 * Al aceptar se cambia el workspace activo del JWT con `unstable_update`, de
 * modo que el usuario aterriza directamente en el workspace compartido.
 */
export async function acceptInvitationAction(
    token: string
): Promise<AcceptInvitationActionResult> {
    const session = await auth()
    if (!session?.user?.id || !session.user.email) {
        return {
            ok: false,
            error: "Debes iniciar sesión para aceptar la invitación.",
        }
    }

    const requestHeaders = await headers()
    const ip =
        requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null

    const result = await acceptInvitation({
        token,
        userId: session.user.id,
        userEmail: session.user.email,
        ip,
    })

    if (!result.ok) {
        return { ok: false, error: result.message }
    }

    if (!session.impersonation && result.data?.workspaceId) {
        await unstable_update({
            user: { workspaceId: result.data.workspaceId },
        })
    }

    revalidatePath("/", "layout")
    return { ok: true, workspaceName: result.data?.workspaceName }
}
