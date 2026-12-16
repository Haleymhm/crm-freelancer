"use server"

import { revalidatePath } from "next/cache"
import { auth, unstable_update } from "@/lib/auth"
import { isMemberOfWorkspace } from "./service"

export interface SwitchWorkspaceResult {
    ok: boolean
    error?: string
}

/**
 * Cambia el workspace activo de la sesión.
 *
 * La membership se comprueba en servidor; el cliente solo envía el id. El
 * JWT se actualiza con `unstable_update` porque la app no monta
 * `SessionProvider`. El `workspaceId` viaja dentro de `session.user` para
 * encajar con el tipo de sesión; el callback `jwt` lo valida contra la
 * membership antes de guardarlo en el token. Durante una impersonación no se
 * permite cambiar el workspace: manda el del usuario objetivo.
 */
export async function switchWorkspaceAction(
    workspaceId: string
): Promise<SwitchWorkspaceResult> {
    const session = await auth()

    if (!session?.user?.id) {
        return { ok: false, error: "No autorizado." }
    }

    if (session.impersonation) {
        return {
            ok: false,
            error: "No se puede cambiar de workspace durante una impersonación.",
        }
    }

    if (!(await isMemberOfWorkspace(session.user.id, workspaceId))) {
        return { ok: false, error: "No perteneces a ese workspace." }
    }

    await unstable_update({ user: { workspaceId } })
    revalidatePath("/", "layout")
    return { ok: true }
}