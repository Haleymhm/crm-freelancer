import "server-only"
import { getAppUrl, isEmailConfigured, sendTrackedEmail } from "@/lib/email"
import { renderWorkspaceInvitationEmail } from "@/lib/email-templates"

export interface InvitationEmailInput {
    to: string
    workspaceName: string
    inviterName: string
    roleLabel: string
    token: string
    expiresAt: Date
    /** Usuario que realiza la invitación, para trazarlo en email_sends. */
    senderUserId: string
    workspaceId: string
}

/** Enlace público de aceptación. El token en claro solo viaja en el correo. */
export function invitationUrl(token: string): string {
    return `${getAppUrl()}/invitaciones/${encodeURIComponent(token)}`
}

/**
 * Envía la invitación. Devuelve false si el transporte no está configurado; el
 * servicio de invitaciones revierte la fila para no dejar invitaciones sin
 * entregar.
 */
export async function sendWorkspaceInvitationEmail(
    input: InvitationEmailInput
): Promise<boolean> {
    if (!isEmailConfigured()) return false

    const rendered = renderWorkspaceInvitationEmail({
        workspaceName: input.workspaceName,
        inviterName: input.inviterName,
        roleLabel: input.roleLabel,
        url: invitationUrl(input.token),
        expiresAt: input.expiresAt,
    })

    await sendTrackedEmail({
        userId: input.senderUserId,
        workspaceId: input.workspaceId,
        kind: "invitation",
        to: input.to,
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
    })

    return true
}
