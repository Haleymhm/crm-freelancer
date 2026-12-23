import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { getStaffSession } from "@/lib/admin/access"
import { ADMIN_AUDIT_ACTIONS, recordAdminAudit } from "@/lib/admin/audit"
import {
    canReactivateUser,
    canResendVerification,
    canRevokeSessions,
    canSuspendUser,
} from "@/lib/admin/policies"
import { adminActionSchema } from "@/lib/validations/admin"
import { sendVerificationEmail } from "@/lib/auth-email"
import { createVerificationToken } from "@/lib/auth-tokens"
import { getAppUrl } from "@/lib/email"
import { isSameOrigin } from "@/lib/http/same-origin"
import { readJsonBody } from "@/lib/http/request"
import { mutationLimiter } from "@/lib/rate-limit"
import {
    assignWorkspacePlan,
    ensurePrimaryWorkspaceForUser,
    resolveWorkspaceSubscription,
} from "@/lib/billing/subscription"
import { getPlanDefinition } from "@/lib/billing/plans"

const noStoreHeaders = {
    "Cache-Control": "no-store, max-age=0",
    Vary: "Cookie",
}

function jsonError(message: string, status: number) {
    return NextResponse.json({ error: message }, { status, headers: noStoreHeaders })
}

export async function POST(
    request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        if (!isSameOrigin(request)) {
            return jsonError("Origen no permitido", 403)
        }

        const staff = await getStaffSession()
        if (!staff) {
            return jsonError("No autorizado", 401)
        }

        const { success } = await mutationLimiter.limit(`admin:${staff.userId}`)
        if (!success) {
            return jsonError("Demasiadas solicitudes. Intenta más tarde.", 429)
        }

        const { id } = await params
        const target = await prisma.user.findUnique({
            where: { id },
            select: {
                id: true,
                email: true,
                name: true,
                role: true,
                emailVerified: true,
                suspendedAt: true,
            },
        })

        if (!target) {
            return jsonError("Usuario no encontrado", 404)
        }

        const bodyResult = await readJsonBody(request)
        if (!bodyResult.ok) return bodyResult.response

        const parsed = adminActionSchema.safeParse(bodyResult.data)
        if (!parsed.success) {
            return NextResponse.json(
                { error: "Acción inválida", details: parsed.error.flatten() },
                { status: 400, headers: noStoreHeaders }
            )
        }

        const ip =
            request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null

        const audit = (
            action: (typeof ADMIN_AUDIT_ACTIONS)[keyof typeof ADMIN_AUDIT_ACTIONS],
            metadata?: Record<string, string | null>
        ) =>
            recordAdminAudit({
                actorId: staff.userId,
                actorEmail: staff.email,
                action,
                targetUserId: target.id,
                targetEmail: target.email,
                metadata: metadata ?? null,
                ip,
            })

        switch (parsed.data.action) {
            case "SUSPENDER": {
                const policy = canSuspendUser(staff.userId, target)
                if (!policy.allowed) {
                    return jsonError(policy.message ?? "No permitido", 400)
                }

                const reason = parsed.data.reason?.trim() || null
                await prisma.user.update({
                    where: { id: target.id },
                    data: {
                        suspendedAt: new Date(),
                        suspensionReason: reason,
                        // Invalida los JWT activos de la cuenta.
                        tokenVersion: { increment: 1 },
                    },
                })
                await audit(ADMIN_AUDIT_ACTIONS.USER_SUSPENDED, { reason })

                return NextResponse.json(
                    { ok: true, message: "Cuenta suspendida." },
                    { headers: noStoreHeaders }
                )
            }

            case "REACTIVAR": {
                const policy = canReactivateUser(target)
                if (!policy.allowed) {
                    return jsonError(policy.message ?? "No permitido", 400)
                }

                await prisma.user.update({
                    where: { id: target.id },
                    data: { suspendedAt: null, suspensionReason: null },
                })
                await audit(ADMIN_AUDIT_ACTIONS.USER_REACTIVATED)

                return NextResponse.json(
                    { ok: true, message: "Cuenta reactivada." },
                    { headers: noStoreHeaders }
                )
            }

            case "REVOCAR_SESIONES": {
                const policy = canRevokeSessions(staff.userId, target)
                if (!policy.allowed) {
                    return jsonError(policy.message ?? "No permitido", 400)
                }

                await prisma.user.update({
                    where: { id: target.id },
                    data: { tokenVersion: { increment: 1 } },
                })
                await audit(ADMIN_AUDIT_ACTIONS.SESSIONS_REVOKED)

                return NextResponse.json(
                    { ok: true, message: "Sesiones revocadas." },
                    { headers: noStoreHeaders }
                )
            }

            case "REENVIAR_VERIFICACION": {
                const policy = canResendVerification(target)
                if (!policy.allowed) {
                    return jsonError(policy.message ?? "No permitido", 400)
                }

                const sent = await sendVerificationEmail({
                    id: target.id,
                    email: target.email,
                    name: target.name,
                })
                if (!sent) {
                    return jsonError(
                        "El envío de correo no está configurado en este entorno.",
                        503
                    )
                }
                await audit(ADMIN_AUDIT_ACTIONS.VERIFICATION_RESENT)

                return NextResponse.json(
                    { ok: true, message: "Correo de verificación reenviado." },
                    { headers: noStoreHeaders }
                )
            }

            case "GENERAR_RESET": {
                const token = await createVerificationToken(target.id, "PASSWORD_RESET")
                const url = `${getAppUrl()}/restablecer?token=${encodeURIComponent(token)}`
                await audit(ADMIN_AUDIT_ACTIONS.PASSWORD_RESET_LINK)

                return NextResponse.json(
                    {
                        ok: true,
                        message: "Enlace generado. Caduca en 60 minutos.",
                        url,
                        expiresInMinutes: 60,
                    },
                    { headers: noStoreHeaders }
                )
            }

            case "CAMBIAR_PLAN": {
                const workspace = await ensurePrimaryWorkspaceForUser({
                    id: target.id,
                    name: target.name,
                    email: target.email,
                })
                const previous = await resolveWorkspaceSubscription(workspace.id)
                const updated = await assignWorkspacePlan(
                    workspace.id,
                    parsed.data.plan,
                    {
                        actorId: staff.userId,
                        actorEmail: staff.email,
                        metadata: { source: "admin_backoffice" },
                    }
                )
                await audit(ADMIN_AUDIT_ACTIONS.PLAN_CHANGED, {
                    plan: updated.plan,
                    previousPlan: previous.subscription.plan,
                    previousStatus: previous.subscription.status,
                    workspaceId: workspace.id,
                    workspaceName: workspace.name,
                })

                return NextResponse.json(
                    {
                        ok: true,
                        message: `Plan actualizado a ${getPlanDefinition(updated.plan).name}.`,
                    },
                    { headers: noStoreHeaders }
                )
            }

            case "AGREGAR_NOTA": {
                const note = await prisma.adminUserNote.create({
                    data: {
                        userId: target.id,
                        authorId: staff.userId,
                        authorEmail: staff.email,
                        body: parsed.data.body,
                    },
                })
                await audit(ADMIN_AUDIT_ACTIONS.NOTE_ADDED, { noteId: note.id })

                return NextResponse.json(
                    { ok: true, message: "Nota agregada." },
                    { headers: noStoreHeaders }
                )
            }
        }
    } catch (error) {
        console.error("admin_action_failed", error)
        return jsonError("No se pudo completar la acción", 500)
    }
}
