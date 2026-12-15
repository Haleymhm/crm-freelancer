import "server-only"
import { randomUUID } from "node:crypto"
import nodemailer, { type Transporter } from "nodemailer"
import { isE2eMode } from "@/lib/e2e-mode"

/**
 * Núcleo de envío de correo por SMTP (Gmail con contraseña de aplicación).
 * Las credenciales viven solo en el servidor y el transporter se crea de
 * forma perezosa para no abrir conexiones durante el build.
 */

export interface EmailAttachment {
    filename: string
    content: Buffer
    contentType?: string
}

export interface SendEmailInput {
    to: string
    subject: string
    text: string
    html: string
    replyTo?: string
    attachments?: EmailAttachment[]
}

export class EmailConfigurationError extends Error {
    constructor(message = "El envío de correo no está configurado.") {
        super(message)
        this.name = "EmailConfigurationError"
    }
}

export class EmailDeliveryError extends Error {
    constructor(message: string) {
        super(message)
        this.name = "EmailDeliveryError"
    }
}

function getGmailUser(): string | null {
    const value = process.env.GMAIL_USER?.trim().toLowerCase()
    return value || null
}

function getGmailPassword(): string | null {
    const value = process.env.GMAIL_APP_PASSWORD?.replace(/\s+/g, "")
    return value || null
}

function isMockEmailTransport(): boolean {
    return isE2eMode()
}

export function isEmailConfigured(): boolean {
    return isMockEmailTransport() || Boolean(getGmailUser() && getGmailPassword())
}

export function getEmailFromName(): string {
    return process.env.EMAIL_FROM_NAME?.trim() || "CRM Freelancer"
}

export function getAppUrl(): string {
    const raw =
        process.env.APP_URL?.trim() ||
        process.env.AUTH_URL?.trim() ||
        process.env.NEXTAUTH_URL?.trim() ||
        "http://localhost:3000"
    return raw.replace(/\/+$/, "")
}

/**
 * Solo la cuenta configurada (o las incluidas en EMAIL_ALLOWED_USERS) puede
 * enviar correos, evitando que otros usuarios registrados usen el Gmail del
 * dueño del CRM.
 */
export function canSendFromAccount(email: string | null | undefined): boolean {
    if (isMockEmailTransport()) return true

    const account = getGmailUser()
    if (!account) return false
    const candidate = email?.trim().toLowerCase()
    if (!candidate) return false

    const allowed = (process.env.EMAIL_ALLOWED_USERS ?? "")
        .split(",")
        .map((entry) => entry.trim().toLowerCase())
        .filter(Boolean)

    if (allowed.length > 0) return allowed.includes(candidate)
    return candidate === account
}

let transporter: Transporter | null = null

function getTransporter(): Transporter {
    const user = getGmailUser()
    const pass = getGmailPassword()
    if (!user || !pass) throw new EmailConfigurationError()

    if (!transporter) {
        transporter = nodemailer.createTransport({
            host: "smtp.gmail.com",
            port: 465,
            secure: true,
            auth: { user, pass },
            pool: false,
            connectionTimeout: 10_000,
            greetingTimeout: 10_000,
            socketTimeout: 15_000,
        })
    }

    return transporter
}

function translateDeliveryError(error: unknown): string {
    const code = (error as { code?: string })?.code ?? ""
    const responseCode = (error as { responseCode?: number })?.responseCode

    if (code === "EAUTH" || responseCode === 535) {
        return "Credenciales de Gmail inválidas. Revisa la contraseña de aplicación."
    }
    if (code === "ECONNECTION" || code === "ESOCKET" || code === "ETIMEDOUT") {
        return "No se pudo conectar con Gmail. Intenta nuevamente más tarde."
    }
    if (code === "EENVELOPE") {
        return "La dirección de destino no es válida."
    }
    return "No se pudo enviar el correo."
}

/**
 * Envía un correo y devuelve el messageId. Nunca registra el cuerpo ni las
 * credenciales: solo el error técnico en el log del servidor.
 */
export async function sendEmail(input: SendEmailInput): Promise<string> {
    if (isMockEmailTransport()) {
        return `e2e-${randomUUID()}@example.invalid`
    }

    const transporter = getTransporter()
    const fromUser = getGmailUser()
    if (!fromUser) throw new EmailConfigurationError()

    try {
        const result = await transporter.sendMail({
            from: `${getEmailFromName()} <${fromUser}>`,
            to: input.to,
            subject: input.subject,
            text: input.text,
            html: input.html,
            replyTo: input.replyTo,
            attachments: input.attachments,
        })
        return result.messageId
    } catch (error) {
        if (error instanceof EmailConfigurationError) throw error
        console.error("email_delivery_failed", {
            code: (error as { code?: string })?.code,
            responseCode: (error as { responseCode?: number })?.responseCode,
        })
        throw new EmailDeliveryError(translateDeliveryError(error))
    }
}

export async function verifyEmailConnection(): Promise<void> {
    if (isMockEmailTransport()) return

    const transporter = getTransporter()
    try {
        await transporter.verify()
    } catch (error) {
        console.error("email_verify_failed", {
            code: (error as { code?: string })?.code,
            responseCode: (error as { responseCode?: number })?.responseCode,
        })
        throw new EmailDeliveryError(translateDeliveryError(error))
    }
}
