export type WorkspaceEmailProviderName = "RESEND" | "GMAIL_SMTP" | "SMTP"

export interface WorkspaceEmailConfigDTO {
    id: string
    provider: WorkspaceEmailProviderName
    fromEmail: string
    fromName: string | null
    replyTo: string | null
    enabled: boolean
    lastVerifiedAt: string | null
    lastError: string | null
    lastErrorAt: string | null
    smtp: {
        host: string
        port: number
        secure: boolean
        user: string | null
    } | null
    hasResendApiKey: boolean
    hasResendWebhookSecret: boolean
    hasSmtpPassword: boolean
    webhookUrl: string | null
}

export interface WorkspaceEmailConfigView {
    source: "PLATFORM" | "WORKSPACE"
    platformConfigured: boolean
    encryptionConfigured: boolean
    config: WorkspaceEmailConfigDTO | null
}
