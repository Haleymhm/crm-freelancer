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

export type EmailTransportName = "smtp" | "resend" | "mock"

export interface SmtpConfig {
    host: string
    port: number
    secure: boolean
    user?: string
    pass?: string
}

export interface ResolvedEmailSettingsBase {
    source: "PLATFORM" | "WORKSPACE"
    /** Id de WorkspaceEmailConfig cuando source es WORKSPACE. */
    configId: string | null
    /** Remitente con formato "Nombre <correo>" o solo correo. */
    from: string
    /** Dirección del remitente sin nombre visible. */
    fromEmail: string | null
    /** replyTo configurado en la identidad del workspace, si existe. */
    replyTo?: string
}

export type ResolvedEmailSettings =
    | (ResolvedEmailSettingsBase & { transport: "mock" })
    | (ResolvedEmailSettingsBase & { transport: "resend"; apiKey: string })
    | (ResolvedEmailSettingsBase & {
          transport: "smtp"
          smtp: SmtpConfig
          /** Los hosts configurados por usuario exigen validación SSRF. */
          enforcePublicHost: boolean
      })

export interface SendEmailResult {
    messageId: string
    provider: EmailTransportName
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
