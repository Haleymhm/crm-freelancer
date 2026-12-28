import "server-only"
import { randomUUID } from "node:crypto"
import nodemailer, { type Transporter } from "nodemailer"
import {
    getActiveEmailTransport,
    getEmailFrom,
    getResendApiKey,
    getSmtpConfig,
    type SmtpConfig,
} from "./config"
import {
    EmailConfigurationError,
    EmailDeliveryError,
    type SendEmailInput,
    type SendEmailResult,
} from "./types"

function translateSmtpError(error: unknown): string {
    const code = (error as { code?: string })?.code ?? ""
    const responseCode = (error as { responseCode?: number })?.responseCode

    if (code === "EAUTH" || responseCode === 535) {
        return "Credenciales SMTP inválidas. Revisa SMTP_USER y SMTP_PASSWORD."
    }
    if (code === "ECONNECTION" || code === "ESOCKET" || code === "ETIMEDOUT") {
        return "No se pudo conectar con el servidor SMTP. Intenta nuevamente más tarde."
    }
    if (code === "EENVELOPE") {
        return "La dirección de destino no es válida."
    }
    return "No se pudo enviar el correo."
}

let cachedTransporter: { key: string; transporter: Transporter } | null = null

function getTransporter(config: SmtpConfig): Transporter {
    const key = JSON.stringify(config)
    if (cachedTransporter?.key === key) return cachedTransporter.transporter

    const transporter = nodemailer.createTransport({
        host: config.host,
        port: config.port,
        secure: config.secure,
        ...(config.user && config.pass
            ? { auth: { user: config.user, pass: config.pass } }
            : {}),
        pool: false,
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 15_000,
    })
    cachedTransporter = { key, transporter }
    return transporter
}

async function sendViaSmtp(
    input: SendEmailInput,
    config: SmtpConfig,
    from: string
): Promise<string> {
    const transporter = getTransporter(config)
    try {
        const result = await transporter.sendMail({
            from,
            to: input.to,
            subject: input.subject,
            text: input.text,
            html: input.html,
            replyTo: input.replyTo,
            attachments: input.attachments,
        })
        return result.messageId
    } catch (error) {
        console.error("email_delivery_failed", {
            provider: "smtp",
            code: (error as { code?: string })?.code,
            responseCode: (error as { responseCode?: number })?.responseCode,
        })
        throw new EmailDeliveryError(translateSmtpError(error))
    }
}

function translateResendError(status: number, detail?: string | null): string {
    if (status === 401 || status === 403) {
        return "Credenciales de Resend inválidas o dominio no verificado."
    }
    if (status === 400 || status === 422) {
        if (detail?.toLowerCase().includes("domain")) {
            return "El dominio remitente no está verificado en Resend."
        }
        return "Resend rechazó los datos del correo. Revisa el destinatario y el remitente."
    }
    if (status === 429) {
        return "Resend alcanzó el límite de envíos. Intenta nuevamente más tarde."
    }
    return "No se pudo enviar el correo con Resend."
}

interface ResendErrorPayload {
    message?: string
    name?: string
    data?: { id?: string }
    id?: string
}

async function sendViaResend(
    input: SendEmailInput,
    apiKey: string,
    from: string
): Promise<string> {
    const body: Record<string, unknown> = {
        from,
        to: [input.to],
        subject: input.subject,
        text: input.text,
        html: input.html,
    }
    if (input.replyTo) body.reply_to = input.replyTo
    if (input.attachments?.length) {
        body.attachments = input.attachments.map((attachment) => ({
            filename: attachment.filename,
            content: attachment.content.toString("base64"),
            ...(attachment.contentType
                ? { content_type: attachment.contentType }
                : {}),
        }))
    }

    let response: Response
    try {
        response = await fetch("https://api.resend.com/emails", {
            method: "POST",
            headers: {
                Authorization: `Bearer ${apiKey}`,
                "Content-Type": "application/json",
            },
            body: JSON.stringify(body),
            signal: AbortSignal.timeout(15_000),
        })
    } catch (error) {
        console.error("email_delivery_failed", {
            provider: "resend",
            code: (error as { name?: string })?.name,
        })
        throw new EmailDeliveryError(
            "No se pudo conectar con Resend. Intenta nuevamente más tarde."
        )
    }

    const payload = (await response.json().catch(() => null)) as
        | ResendErrorPayload
        | null
    if (!response.ok) {
        console.error("email_delivery_failed", {
            provider: "resend",
            status: response.status,
            code: payload?.name,
        })
        throw new EmailDeliveryError(
            translateResendError(response.status, payload?.message)
        )
    }

    const messageId =
        typeof payload?.id === "string"
            ? payload.id
            : typeof payload?.data?.id === "string"
              ? payload.data.id
              : null
    if (!messageId) {
        throw new EmailDeliveryError("Resend no devolvió un identificador de envío.")
    }
    return messageId
}

async function verifySmtp(config: SmtpConfig): Promise<void> {
    const transporter = getTransporter(config)
    try {
        await transporter.verify()
    } catch (error) {
        console.error("email_verify_failed", {
            provider: "smtp",
            code: (error as { code?: string })?.code,
            responseCode: (error as { responseCode?: number })?.responseCode,
        })
        throw new EmailDeliveryError(translateSmtpError(error))
    }
}

async function verifyResend(apiKey: string): Promise<void> {
    let response: Response
    try {
        response = await fetch("https://api.resend.com/domains", {
            headers: { Authorization: `Bearer ${apiKey}` },
            signal: AbortSignal.timeout(15_000),
        })
    } catch (error) {
        console.error("email_verify_failed", {
            provider: "resend",
            code: (error as { name?: string })?.name,
        })
        throw new EmailDeliveryError(
            "No se pudo conectar con Resend. Intenta nuevamente más tarde."
        )
    }

    if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as
            | ResendErrorPayload
            | null
        console.error("email_verify_failed", {
            provider: "resend",
            status: response.status,
            code: payload?.name,
        })
        throw new EmailDeliveryError(
            translateResendError(response.status, payload?.message)
        )
    }
}

/** Envía usando el transporte activo y devuelve messageId más el proveedor. */
export async function sendEmailWithResult(
    input: SendEmailInput
): Promise<SendEmailResult> {
    const transport = getActiveEmailTransport()
    if (!transport) throw new EmailConfigurationError()

    if (transport === "mock") {
        return {
            messageId: `e2e-${randomUUID()}@example.invalid`,
            provider: "mock",
        }
    }

    const from = getEmailFrom()
    if (!from) throw new EmailConfigurationError("Falta configurar EMAIL_FROM.")

    if (transport === "resend") {
        const apiKey = getResendApiKey()
        if (!apiKey) throw new EmailConfigurationError("Falta configurar RESEND_API_KEY.")
        const messageId = await sendViaResend(input, apiKey, from)
        return { messageId, provider: "resend" }
    }

    const config = getSmtpConfig()
    if (!config) throw new EmailConfigurationError("Falta configurar el servidor SMTP.")
    const messageId = await sendViaSmtp(input, config, from)
    return { messageId, provider: "smtp" }
}

/** Compatibilidad: devuelve solo el messageId del correo enviado. */
export async function sendEmail(input: SendEmailInput): Promise<string> {
    const result = await sendEmailWithResult(input)
    return result.messageId
}

export async function verifyEmailConnection(): Promise<void> {
    const transport = getActiveEmailTransport()
    if (!transport) throw new EmailConfigurationError()
    if (transport === "mock") return

    if (transport === "resend") {
        const apiKey = getResendApiKey()
        if (!apiKey) throw new EmailConfigurationError("Falta configurar RESEND_API_KEY.")
        await verifyResend(apiKey)
        return
    }

    const config = getSmtpConfig()
    if (!config) throw new EmailConfigurationError("Falta configurar el servidor SMTP.")
    await verifySmtp(config)
}
