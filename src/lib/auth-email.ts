import "server-only"
import { createVerificationToken } from "@/lib/auth-tokens"
import {
    getAppUrl,
    isEmailConfigured,
    sendTrackedEmail,
} from "@/lib/email"
import {
    renderPasswordResetEmail,
    renderVerificationEmail,
    renderWelcomeEmail,
} from "@/lib/email-templates"

interface AuthEmailUser {
    id: string
    email: string
    name: string | null
}

/**
 * Envía el correo de verificación. Si el transporte no está configurado
 * devuelve false sin romper el registro; con verificación obligatoria el
 * usuario podrá pedir un reenvío desde el login.
 */
export async function sendVerificationEmail(user: AuthEmailUser): Promise<boolean> {
    if (!isEmailConfigured()) return false

    const token = await createVerificationToken(user.id, "EMAIL_VERIFICATION")
    const url = `${getAppUrl()}/verificar-email?token=${encodeURIComponent(token)}`
    const rendered = renderVerificationEmail({ name: user.name, url })

    await sendTrackedEmail({
        userId: user.id,
        workspaceId: null,
        kind: "auth_verification",
        to: user.email,
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
    })

    return true
}

/**
 * Envía el enlace de restablecimiento. Devuelve false si el transporte no
 * está configurado; el endpoint responde igual para no revelar si el correo
 * existe.
 */
export async function sendPasswordResetEmail(user: AuthEmailUser): Promise<boolean> {
    if (!isEmailConfigured()) return false

    const token = await createVerificationToken(user.id, "PASSWORD_RESET")
    const url = `${getAppUrl()}/restablecer?token=${encodeURIComponent(token)}`
    const rendered = renderPasswordResetEmail({ name: user.name, url })

    await sendTrackedEmail({
        userId: user.id,
        workspaceId: null,
        kind: "auth_password_reset",
        to: user.email,
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
    })

    return true
}

/** Envía el correo de bienvenida cuando la cuenta completa la verificación. */
export async function sendWelcomeEmail(user: AuthEmailUser): Promise<boolean> {
    if (!isEmailConfigured()) return false

    const rendered = renderWelcomeEmail({
        name: user.name,
        url: `${getAppUrl()}/login`,
    })

    await sendTrackedEmail({
        userId: user.id,
        workspaceId: null,
        kind: "auth_welcome",
        to: user.email,
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
    })

    return true
}
