import "server-only"
import type { WorkspaceEmailConfig, WorkspaceEmailProvider } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { isE2eMode } from "@/lib/e2e-mode"
import {
    canSendFromAccount,
    getAppUrl,
    getPlatformEmailSettings,
    isEmailConfigured,
} from "./config"
import {
    decryptSecret,
    encryptSecret,
    EmailConfigEncryptionError,
    isEmailConfigEncryptionConfigured,
} from "./encryption"
import { isAuthEmailKind } from "./kinds"
import {
    isAllowedSmtpPort,
    isValidSmtpHostSyntax,
    resolvePublicSmtpHost,
    SmtpHostValidationError,
} from "./smtp-validation"
import {
    EmailConfigurationError,
    type ResolvedEmailSettings,
} from "./types"
import type { WorkspaceEmailConfigInput } from "@/lib/validations/workspace-email"
import type {
    WorkspaceEmailConfigDTO,
    WorkspaceEmailConfigView,
} from "@/types/workspace-email"

export class WorkspaceEmailConfigValidationError extends Error {
    constructor(message: string) {
        super(message)
        this.name = "WorkspaceEmailConfigValidationError"
    }
}

type WorkspaceEmailConfigRecord = WorkspaceEmailConfig & {
    workspace?: { name: string } | null
}

const EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/
const FALLBACK_FROM_NAME = "CRM Freelancer"

function loadWorkspaceEmailConfig(
    workspaceId: string
): Promise<WorkspaceEmailConfigRecord | null> {
    return prisma.workspaceEmailConfig.findUnique({
        where: { workspaceId },
        include: { workspace: { select: { name: true } } },
    })
}

function sanitizeDisplayName(value: string | null | undefined): string {
    return (value ?? "").replace(/[\r\n<>]/g, " ").trim()
}

function formatFromAddress(
    name: string | null | undefined,
    email: string
): string {
    const display = sanitizeDisplayName(name) || FALLBACK_FROM_NAME
    return `${display} <${email}>`
}

function decryptStoredSecret(envelope: string): string {
    try {
        const value = decryptSecret(envelope)
        if (!value) throw new Error("empty")
        return value
    } catch (error) {
        if (error instanceof EmailConfigEncryptionError) {
            throw new EmailConfigurationError(error.message)
        }
        throw new EmailConfigurationError(
            "No se pudo descifrar la configuración de correo del workspace."
        )
    }
}

function assertStoredFromEmail(value: string): string {
    const email = value.trim().toLowerCase()
    if (!EMAIL_RE.test(email)) {
        throw new EmailConfigurationError(
            "El remitente configurado del workspace no es válido."
        )
    }
    return email
}

function buildWorkspaceSettings(
    record: WorkspaceEmailConfigRecord
): ResolvedEmailSettings {
    const fromEmail = assertStoredFromEmail(record.fromEmail)
    const workspaceName = record.workspace?.name ?? null
    const base = {
        source: "WORKSPACE" as const,
        configId: record.id,
        from: formatFromAddress(record.fromName ?? workspaceName, fromEmail),
        fromEmail,
        ...(record.replyTo?.trim()
            ? { replyTo: record.replyTo.trim().toLowerCase() }
            : {}),
    }

    if (record.provider === "RESEND") {
        if (!record.resendApiKeyEncrypted) {
            throw new EmailConfigurationError(
                "Falta configurar la API key de Resend del workspace."
            )
        }
        const apiKey = decryptStoredSecret(record.resendApiKeyEncrypted)
        if (isE2eMode()) return { ...base, transport: "mock" }
        return { ...base, transport: "resend", apiKey }
    }

    if (record.provider === "GMAIL_SMTP") {
        if (!record.smtpPasswordEncrypted) {
            throw new EmailConfigurationError(
                "Falta configurar la contraseña de aplicación de Gmail."
            )
        }
        const pass = decryptStoredSecret(record.smtpPasswordEncrypted)
        if (isE2eMode()) return { ...base, transport: "mock" }
        return {
            ...base,
            transport: "smtp",
            smtp: {
                host: "smtp.gmail.com",
                port: 465,
                secure: true,
                user: fromEmail,
                pass,
            },
            enforcePublicHost: true,
        }
    }

    // SMTP genérico
    const host = record.smtpHost?.trim().toLowerCase() ?? ""
    const port = record.smtpPort ?? 0
    if (!isValidSmtpHostSyntax(host) || !isAllowedSmtpPort(port)) {
        throw new EmailConfigurationError(
            "La configuración SMTP del workspace está incompleta."
        )
    }
    const user = record.smtpUser?.trim() || undefined
    let pass: string | undefined
    if (user) {
        if (!record.smtpPasswordEncrypted) {
            throw new EmailConfigurationError(
                "Falta configurar la contraseña SMTP del workspace."
            )
        }
        pass = decryptStoredSecret(record.smtpPasswordEncrypted)
    }
    if (isE2eMode()) return { ...base, transport: "mock" }
    return {
        ...base,
        transport: "smtp",
        smtp: {
            host,
            port,
            secure: record.smtpSecure,
            ...(user ? { user } : {}),
            ...(pass ? { pass } : {}),
        },
        enforcePublicHost: true,
    }
}

/** Configuración activa del workspace sin resolver secretos. */
export async function hasActiveWorkspaceEmailConfig(
    workspaceId: string
): Promise<boolean> {
    return (await getActiveWorkspaceEmailConfigId(workspaceId)) !== null
}

export async function getActiveWorkspaceEmailConfigId(
    workspaceId: string
): Promise<string | null> {
    const record = await prisma.workspaceEmailConfig.findUnique({
        where: { workspaceId },
        select: { id: true, enabled: true },
    })
    return record?.enabled ? record.id : null
}

/**
 * Resuelve la configuración de envío según el tipo de correo:
 * - autenticación: siempre plataforma;
 * - negocio: workspace si tiene configuración activa, si no plataforma.
 * Si la configuración del workspace existe y está rota, se lanza error visible
 * (nunca hay fallback silencioso a la plataforma).
 */
export async function resolveEmailSettingsForSend(input: {
    workspaceId?: string | null
    kind: string
}): Promise<ResolvedEmailSettings> {
    if (isAuthEmailKind(input.kind)) return getPlatformEmailSettings()
    if (!input.workspaceId) return getPlatformEmailSettings()

    const record = await loadWorkspaceEmailConfig(input.workspaceId)
    if (!record || !record.enabled) return getPlatformEmailSettings()
    return buildWorkspaceSettings(record)
}

export interface BusinessEmailAccess {
    configured: boolean
    canSend: boolean
}

/**
 * Permisos de envío de negocio: con configuración propia del workspace basta
 * la membresía (ya validada por el caller); sin ella se aplican las reglas de
 * la configuración de plataforma (EMAIL_ALLOWED_USERS, etc.).
 */
export async function getBusinessEmailAccess(input: {
    workspaceId: string
    email: string | null | undefined
}): Promise<BusinessEmailAccess> {
    if (await hasActiveWorkspaceEmailConfig(input.workspaceId)) {
        return { configured: true, canSend: true }
    }
    if (!isEmailConfigured()) return { configured: false, canSend: false }
    return { configured: true, canSend: canSendFromAccount(input.email) }
}

export async function getWorkspaceEmailConfigView(
    workspaceId: string
): Promise<WorkspaceEmailConfigView> {
    const record = await prisma.workspaceEmailConfig.findUnique({
        where: { workspaceId },
    })
    const platformConfigured = isEmailConfigured()
    const encryptionConfigured = isEmailConfigEncryptionConfigured()

    if (!record) {
        return {
            source: "PLATFORM",
            platformConfigured,
            encryptionConfigured,
            config: null,
        }
    }

    const hasResendWebhookSecret = Boolean(record.resendWebhookSecretEncrypted)
    return {
        source: record.enabled ? "WORKSPACE" : "PLATFORM",
        platformConfigured,
        encryptionConfigured,
        config: {
            id: record.id,
            provider: record.provider as WorkspaceEmailConfigDTO["provider"],
            fromEmail: record.fromEmail,
            fromName: record.fromName,
            replyTo: record.replyTo,
            enabled: record.enabled,
            lastVerifiedAt: record.lastVerifiedAt?.toISOString() ?? null,
            lastError: record.lastError,
            lastErrorAt: record.lastErrorAt?.toISOString() ?? null,
            smtp:
                record.provider === "SMTP"
                    ? {
                          host: record.smtpHost ?? "",
                          port: record.smtpPort ?? 0,
                          secure: record.smtpSecure,
                          user: record.smtpUser,
                      }
                    : record.provider === "GMAIL_SMTP"
                      ? {
                            host: "smtp.gmail.com",
                            port: 465,
                            secure: true,
                            user: record.fromEmail,
                        }
                      : null,
            hasResendApiKey: Boolean(record.resendApiKeyEncrypted),
            hasResendWebhookSecret,
            hasSmtpPassword: Boolean(record.smtpPasswordEncrypted),
            webhookUrl:
                record.provider === "RESEND" && hasResendWebhookSecret
                    ? `${getAppUrl()}/api/webhooks/resend/${record.id}`
                    : null,
        },
    }
}

export interface UpsertWorkspaceEmailConfigInput {
    workspaceId: string
    actorId: string
    input: WorkspaceEmailConfigInput
}

/**
 * Crea o reemplaza la configuración de correo del workspace. Los secretos se
 * cifran antes de guardar, se conservan al actualizar si no se envían nuevos
 * (mismo proveedor) y nunca se devuelven en claro.
 */
export async function upsertWorkspaceEmailConfig({
    workspaceId,
    actorId,
    input,
}: UpsertWorkspaceEmailConfigInput): Promise<WorkspaceEmailConfigView> {
    if (!isEmailConfigEncryptionConfigured()) {
        throw new EmailConfigEncryptionError(
            "El cifrado de configuración de correo no está configurado en el servidor."
        )
    }

    const existing = await prisma.workspaceEmailConfig.findUnique({
        where: { workspaceId },
    })
    const sameProvider = existing?.provider === input.provider

    const fromEmail = input.fromEmail.trim().toLowerCase()
    const fromName = input.fromName?.trim() || null
    const replyTo = input.replyTo?.trim().toLowerCase() || null

    const encryptRequired = (
        value: string | undefined,
        existingEncrypted: string | null | undefined,
        message: string
    ): string => {
        const trimmed = value?.trim()
        if (trimmed) return encryptSecret(trimmed)
        if (sameProvider && existingEncrypted) return existingEncrypted
        throw new WorkspaceEmailConfigValidationError(message)
    }

    const encryptOptional = (
        value: string | undefined,
        existingEncrypted: string | null | undefined
    ): string | null => {
        const trimmed = value?.trim()
        if (trimmed) return encryptSecret(trimmed)
        if (sameProvider && existingEncrypted) return existingEncrypted
        return null
    }

    let data: Omit<
        WorkspaceEmailConfig,
        | "id"
        | "workspaceId"
        | "enabled"
        | "lastVerifiedAt"
        | "lastError"
        | "lastErrorAt"
        | "createdById"
        | "updatedById"
        | "createdAt"
        | "updatedAt"
    >

    if (input.provider === "RESEND") {
        const resendApiKeyEncrypted = encryptRequired(
            input.apiKey,
            existing?.resendApiKeyEncrypted,
            "La API key de Resend es obligatoria."
        )
        const resendWebhookSecretEncrypted = encryptOptional(
            input.webhookSecret,
            existing?.resendWebhookSecretEncrypted
        )
        data = {
            provider: "RESEND",
            fromEmail,
            fromName,
            replyTo,
            resendApiKeyEncrypted,
            resendWebhookSecretEncrypted,
            smtpHost: null,
            smtpPort: null,
            smtpSecure: true,
            smtpUser: null,
            smtpPasswordEncrypted: null,
        }
    } else if (input.provider === "GMAIL_SMTP") {
        const appPassword = input.appPassword?.replace(/\s+/g, "")
        const smtpPasswordEncrypted = encryptRequired(
            appPassword,
            existing?.smtpPasswordEncrypted,
            "La contraseña de aplicación de Gmail es obligatoria."
        )
        data = {
            provider: "GMAIL_SMTP",
            fromEmail,
            fromName,
            replyTo,
            resendApiKeyEncrypted: null,
            resendWebhookSecretEncrypted: null,
            smtpHost: "smtp.gmail.com",
            smtpPort: 465,
            smtpSecure: true,
            smtpUser: fromEmail,
            smtpPasswordEncrypted,
        }
    } else {
        const host = input.host.trim().toLowerCase()
        if (!isValidSmtpHostSyntax(host)) {
            throw new WorkspaceEmailConfigValidationError(
                "El servidor SMTP no es válido."
            )
        }
        if (!isAllowedSmtpPort(input.port)) {
            throw new WorkspaceEmailConfigValidationError(
                "Puerto SMTP no permitido. Usa 25, 465, 587 o 2525."
            )
        }
        try {
            await resolvePublicSmtpHost(host)
        } catch (error) {
            if (error instanceof SmtpHostValidationError) {
                throw new WorkspaceEmailConfigValidationError(error.message)
            }
            throw error
        }

        const user = input.user?.trim() || null
        const password = input.password?.trim()
        if (!user && password) {
            throw new WorkspaceEmailConfigValidationError(
                "El usuario SMTP es obligatorio si se indica contraseña."
            )
        }
        let smtpPasswordEncrypted: string | null = null
        if (user) {
            smtpPasswordEncrypted = encryptRequired(
                password,
                existing?.smtpPasswordEncrypted,
                "La contraseña SMTP es obligatoria cuando hay usuario."
            )
        }

        data = {
            provider: "SMTP",
            fromEmail,
            fromName,
            replyTo,
            resendApiKeyEncrypted: null,
            resendWebhookSecretEncrypted: null,
            smtpHost: host,
            smtpPort: input.port,
            smtpSecure: input.secure,
            smtpUser: user,
            smtpPasswordEncrypted,
        }
    }

    await prisma.workspaceEmailConfig.upsert({
        where: { workspaceId },
        create: {
            workspaceId,
            ...data,
            enabled: true,
            lastVerifiedAt: null,
            lastError: null,
            lastErrorAt: null,
            createdById: actorId,
            updatedById: actorId,
        },
        update: {
            ...data,
            updatedById: actorId,
            lastVerifiedAt: null,
            lastError: null,
            lastErrorAt: null,
        },
    })

    return getWorkspaceEmailConfigView(workspaceId)
}

export async function removeWorkspaceEmailConfig(
    workspaceId: string
): Promise<{ removed: boolean; provider: WorkspaceEmailProvider | null }> {
    const existing = await prisma.workspaceEmailConfig.findUnique({
        where: { workspaceId },
        select: { provider: true },
    })
    const result = await prisma.workspaceEmailConfig.deleteMany({
        where: { workspaceId },
    })
    return {
        removed: result.count > 0,
        provider: existing?.provider ?? null,
    }
}

export async function markWorkspaceEmailConfigVerified(
    configId: string
): Promise<void> {
    try {
        await prisma.workspaceEmailConfig.updateMany({
            where: { id: configId, enabled: true },
            data: {
                lastVerifiedAt: new Date(),
                lastError: null,
                lastErrorAt: null,
            },
        })
    } catch (error) {
        console.error("workspace_email_config_verify_update_failed", {
            configId,
            error: error instanceof Error ? error.message : String(error),
        })
    }
}

export async function markWorkspaceEmailConfigError(
    configId: string,
    message: string
): Promise<void> {
    try {
        await prisma.workspaceEmailConfig.updateMany({
            where: { id: configId },
            data: {
                lastError: message.slice(0, 500),
                lastErrorAt: new Date(),
            },
        })
    } catch (error) {
        console.error("workspace_email_config_error_update_failed", {
            configId,
            error: error instanceof Error ? error.message : String(error),
        })
    }
}
