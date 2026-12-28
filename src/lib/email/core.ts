import "server-only"
import { randomUUID } from "node:crypto"
import nodemailer, { type Transporter } from "nodemailer"
import { getPlatformEmailSettings } from "./config"
import {
    isAllowedSmtpPort,
    resolvePublicSmtpHost,
    SmtpHostValidationError,
} from "./smtp-validation"
import {
    EmailConfigurationError,
    EmailDeliveryError,
    type ResolvedEmailSettings,
    type SendEmailInput,
    type SendEmailResult,
    type SmtpConfig,
} from "./types"

function translateSmtpError(error: unknown): string {
    const code = (error as { code?: string })?.code ?? ""
    const responseCode = (error as { responseCode?: number })?.responseCode

    if (code === "EAUTH" || responseCode === 535) {
        return "Credenciales SMTP inválidas."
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

function buildPlatformTransporter(config: SmtpConfig): Transporter {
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

/**
 * Transporte SMTP para configuraciones de workspace: valida el puerto, exige
 * TLS (directo o STARTTLS) y resuelve el DNS en cada conexión comprobando que
 * todas las direcciones sean públicas. Se conecta a la IP ya validada para
 * evitar DNS rebinding, manteniendo el hostname como servername TLS.
 */
async function buildWorkspaceTransporter(config: SmtpConfig): Promise<Transporter> {
    if (!isAllowedSmtpPort(config.port)) {
        throw new EmailConfigurationError(
            "El puerto SMTP configurado no está permitido."
        )
    }
    if ((config.user || config.pass) && !config.user) {
        throw new EmailConfigurationError("Falta el usuario SMTP.")
    }
    if (config.user && !config.pass) {
        throw new EmailConfigurationError("Falta la contraseña SMTP.")
    }

    let resolved: { hostname: string; addresses: string[] }
    try {
        resolved = await resolvePublicSmtpHost(config.host)
    } catch (error) {
        if (error instanceof SmtpHostValidationError) {
            throw new EmailDeliveryError(error.message)
        }
        throw new EmailDeliveryError("El servidor SMTP configurado no es válido.")
    }

    const address = resolved.addresses[0]
    return nodemailer.createTransport({
        host: address,
        port: config.port,
        secure: config.secure,
        requireTLS: !config.secure,
        tls: {
            servername: resolved.hostname,
            rejectUnauthorized: true,
        },
        ...(config.user && config.pass
            ? { auth: { user: config.user, pass: config.pass } }
            : {}),
        pool: false,
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 15_000,
    })
}

async function getSmtpTransporter(
    config: SmtpConfig,
    enforcePublicHost: boolean
): Promise<Transporter> {
    if (enforcePublicHost) return buildWorkspaceTransporter(config)
    return buildPlatformTransporter(config)
}

async function sendViaSmtp(
    input: SendEmailInput,
    config: SmtpConfig,
    from: string,
    enforcePublicHost: boolean
): Promise<string> {
    const transporter = await getSmtpTransporter(config, enforcePublicHost)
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

async function verifySmtp(
    config: SmtpConfig,
    enforcePublicHost: boolean
): Promise<void> {
    const transporter = await getSmtpTransporter(config, enforcePublicHost)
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

/**
 * Envía usando la configuración resuelta (workspace o plataforma) y devuelve
 * messageId más el proveedor. Sin segundo argumento conserva el
 * comportamiento de la Fase 2: configuración de plataforma por variables.
 */
export async function sendEmailWithResult(
    input: SendEmailInput,
    settings?: ResolvedEmailSettings
): Promise<SendEmailResult> {
    const resolved = settings ?? getPlatformEmailSettings()

    if (resolved.transport === "mock") {
        return {
            messageId: `e2e-${randomUUID()}@example.invalid`,
            provider: "mock",
        }
    }

    if (!resolved.from) {
        throw new EmailConfigurationError("Falta configurar EMAIL_FROM.")
    }

    if (resolved.transport === "resend") {
        const messageId = await sendViaResend(
            input,
            resolved.apiKey,
            resolved.from
        )
        return { messageId, provider: "resend" }
    }

    const messageId = await sendViaSmtp(
        input,
        resolved.smtp,
        resolved.from,
        resolved.enforcePublicHost
    )
    return { messageId, provider: "smtp" }
}

/** Compatibilidad: devuelve solo el messageId del correo enviado. */
export async function sendEmail(
    input: SendEmailInput,
    settings?: ResolvedEmailSettings
): Promise<string> {
    const result = await sendEmailWithResult(input, settings)
    return result.messageId
}

export async function verifyEmailConnection(
    settings?: ResolvedEmailSettings
): Promise<void> {
    const resolved = settings ?? getPlatformEmailSettings()
    if (resolved.transport === "mock") return

    if (resolved.transport === "resend") {
        await verifyResend(resolved.apiKey)
        return
    }

    await verifySmtp(resolved.smtp, resolved.enforcePublicHost)
}
