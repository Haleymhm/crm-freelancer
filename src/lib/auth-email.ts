import "server-only"
import { createVerificationToken } from "@/lib/auth-tokens"
import {
    getAppUrl,
    isEmailConfigured,
    sendEmail,
} from "@/lib/email"
import {
    renderPasswordResetEmail,
    renderVerificationEmail,
} from "@/lib/email-templates"

interface AuthEmailUser {
    id: string
    email: string
    name: string | null
}

/**
 * Envía el correo de verificación. Si SMTP no está configurado devuelve false
 * sin romper el registro; el usuario podrá iniciar sesión (la verificación es
 * opcional salvo que REQUIRE_EMAIL_VERIFICATION=true).
 */
export async function sendVerificationEmail(user: AuthEmailUser): Promise<boolean> {
    if (!isEmailConfigured()) return false

    const token = await createVerificationToken(user.id, "EMAIL_VERIFICATION")
    const url = `${getAppUrl()}/verificar-email?token=${encodeURIComponent(token)}`
    const rendered = renderVerificationEmail({ name: user.name, url })

    await sendEmail({
        to: user.email,
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
    })

    return true
}

/**
 * Envía el enlace de restablecimiento. Devuelve false si SMTP no está
 * configurado o el envío falla; el endpoint responde igual para no revelar si
 * el correo existe.
 */
export async function sendPasswordResetEmail(user: AuthEmailUser): Promise<boolean> {
    if (!isEmailConfigured()) return false

    const token = await createVerificationToken(user.id, "PASSWORD_RESET")
    const url = `${getAppUrl()}/restablecer?token=${encodeURIComponent(token)}`
    const rendered = renderPasswordResetEmail({ name: user.name, url })

    await sendEmail({
        to: user.email,
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
    })

    return true
}
