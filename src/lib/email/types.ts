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
