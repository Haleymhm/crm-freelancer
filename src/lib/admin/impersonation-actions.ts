"use server"

import { headers } from "next/headers"
import { redirect } from "next/navigation"
import { auth, unstable_update } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { requireStaff } from "@/lib/admin/access"
import {
    createImpersonation,
    endImpersonation,
} from "@/lib/admin/impersonation"
import { canImpersonateUser } from "@/lib/admin/policies"
import { impersonationSchema } from "@/lib/validations/admin"

export interface StartImpersonationState {
    error?: string
}

export async function startImpersonationAction(
    _previousState: StartImpersonationState,
    formData: FormData
): Promise<StartImpersonationState> {
    const staff = await requireStaff()

    const targetId = String(formData.get("userId") ?? "")
    const parsed = impersonationSchema.safeParse({
        reason: String(formData.get("reason") ?? ""),
    })

    if (!parsed.success) {
        return {
            error: parsed.error.issues[0]?.message ?? "Motivo inválido.",
        }
    }

    const target = await prisma.user.findUnique({
        where: { id: targetId },
        select: {
            id: true,
            email: true,
            name: true,
            role: true,
            emailVerified: true,
            suspendedAt: true,
        },
    })

    if (!target) return { error: "Usuario no encontrado." }

    const policy = canImpersonateUser(staff.userId, target)
    if (!policy.allowed) {
        return { error: policy.message ?? "No permitido." }
    }

    const ip =
        (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() ?? null

    const impersonation = await createImpersonation(
        { userId: staff.userId, email: staff.email },
        target,
        parsed.data.reason,
        ip
    )

    await unstable_update({ impersonation })

    redirect("/")
}

/**
 * Termina la impersonación actual, la audita y devuelve al staff al detalle
 * del usuario que estaba revisando.
 */
export async function stopImpersonationAction(): Promise<void> {
    const session = await auth()
    const impersonation = session?.impersonation

    if (!impersonation) {
        redirect("/")
    }

    await endImpersonation(impersonation.id, impersonation.actorId, "manual")
    await unstable_update({ impersonation: null })

    redirect(`/admin/usuarios/${impersonation.targetId}`)
}
