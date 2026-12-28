import "server-only"
import { isE2eMode } from "@/lib/e2e-mode"
import {
    EmailConfigurationError,
    type EmailTransportName,
    type ResolvedEmailSettings,
    type SmtpConfig,
} from "./types"

export type { SmtpConfig }

const EMAIL_ADDRESS_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/

function normalizeTransport(): string {
    const raw = process.env.EMAIL_TRANSPORT?.trim().toLowerCase()
    if (raw) return raw
    if (process.env.RESEND_API_KEY?.trim()) return "resend"
    return "smtp"
}

/** Proveedor seleccionado por EMAIL_TRANSPORT (o inferido por variables). */
export function getEmailTransportName(): EmailTransportName | "invalid" {
    const name = normalizeTransport()
    if (name === "smtp" || name === "resend" || name === "mock") return name
    return "invalid"
}

function isMockTransportAllowed(): boolean {
    return isE2eMode() || process.env.NODE_ENV !== "production"
}

export function isMockEmailTransport(): boolean {
    return getEmailTransportName() === "mock" && isMockTransportAllowed()
}

function getGmailUser(): string | null {
    const value = process.env.GMAIL_USER?.trim().toLowerCase()
    return value || null
}

function getGmailPassword(): string | null {
    const value = process.env.GMAIL_APP_PASSWORD?.replace(/\s+/g, "")
    return value || null
}

export function getResendApiKey(): string | null {
    const value = process.env.RESEND_API_KEY?.trim()
    return value || null
}

/**
 * SMTP configurable (SMTP_HOST/SMTP_PORT/SMTP_USER/SMTP_PASSWORD). Sin
 * SMTP_HOST mantiene compatibilidad con Gmail usando GMAIL_USER y
 * GMAIL_APP_PASSWORD.
 */
export function getSmtpConfig(): SmtpConfig | null {
    const explicitHost = process.env.SMTP_HOST?.trim() || null
    const gmailUser = getGmailUser()
    const gmailPassword = getGmailPassword()

    const host = explicitHost || (gmailUser && gmailPassword ? "smtp.gmail.com" : null)
    if (!host) return null

    const user = explicitHost
        ? process.env.SMTP_USER?.trim() || undefined
        : gmailUser ?? undefined
    const pass = explicitHost
        ? process.env.SMTP_PASSWORD?.trim() || undefined
        : gmailPassword ?? undefined

    if ((user && !pass) || (!user && pass)) return null

    const rawPort = process.env.SMTP_PORT?.trim()
    const port = rawPort ? Number(rawPort) : explicitHost ? 587 : 465
    if (!Number.isInteger(port) || port <= 0 || port > 65535) return null

    const secure =
        process.env.SMTP_SECURE !== undefined
            ? process.env.SMTP_SECURE === "true"
            : port === 465

    return {
        host,
        port,
        secure,
        ...(user ? { user } : {}),
        ...(pass ? { pass } : {}),
    }
}

export function getEmailFromName(): string {
    return process.env.EMAIL_FROM_NAME?.trim() || "CRM Freelancer"
}

function extractEmailAddress(value: string | null | undefined): string | null {
    const raw = value?.trim()
    if (!raw) return null
    const bracketed = raw.match(/<([^<>]+)>/)
    const candidate = (bracketed ? bracketed[1] : raw).trim().toLowerCase()
    return EMAIL_ADDRESS_RE.test(candidate) ? candidate : null
}

/**
 * Remitente configurado con EMAIL_FROM (dominio del producto). Acepta
 * "Nombre <hola@dominio.cl>" o solo "hola@dominio.cl" y aplica EMAIL_FROM_NAME.
 */
export function getEmailFrom(): string | null {
    const configured = process.env.EMAIL_FROM?.trim()
    if (configured) {
        const address = extractEmailAddress(configured)
        if (!address) return null
        return configured.includes("<")
            ? configured
            : `${getEmailFromName()} <${address}>`
    }

    if (getEmailTransportName() === "smtp") {
        const gmail = getGmailUser()
        if (gmail) return `${getEmailFromName()} <${gmail}>`
    }

    return null
}

export function getEmailFromAddress(): string | null {
    return extractEmailAddress(getEmailFrom())
}

export function getAppUrl(): string {
    const raw =
        process.env.APP_URL?.trim() ||
        process.env.AUTH_URL?.trim() ||
        process.env.NEXTAUTH_URL?.trim() ||
        "http://localhost:3000"
    return raw.replace(/\/+$/, "")
}

/** Devuelve el transporte activo solo si tiene toda su configuración lista. */
export function getActiveEmailTransport(): EmailTransportName | null {
    const name = getEmailTransportName()
    if (name === "mock") return isMockEmailTransport() ? "mock" : null
    if (name === "resend") {
        return getResendApiKey() && getEmailFrom() ? "resend" : null
    }
    if (name === "smtp") {
        return getSmtpConfig() && getEmailFrom() ? "smtp" : null
    }
    return null
}

export function isEmailConfigured(): boolean {
    return getActiveEmailTransport() !== null
}

/**
 * Configuración de plataforma resuelta (variables de entorno) lista para
 * enviar o verificar. Lanza EmailConfigurationError si falta algo y conserva
 * los mismos mensajes que el flujo de la Fase 2.
 */
export function getPlatformEmailSettings(): ResolvedEmailSettings {
    const transport = getActiveEmailTransport()
    if (!transport) throw new EmailConfigurationError()

    const from = getEmailFrom()
    const fromEmail = getEmailFromAddress()

    if (transport === "mock") {
        return {
            source: "PLATFORM",
            configId: null,
            transport: "mock",
            from: from ?? "",
            fromEmail,
        }
    }

    if (!from) {
        throw new EmailConfigurationError("Falta configurar EMAIL_FROM.")
    }

    if (transport === "resend") {
        const apiKey = getResendApiKey()
        if (!apiKey) {
            throw new EmailConfigurationError("Falta configurar RESEND_API_KEY.")
        }
        return {
            source: "PLATFORM",
            configId: null,
            transport: "resend",
            from,
            fromEmail,
            apiKey,
        }
    }

    const smtp = getSmtpConfig()
    if (!smtp) {
        throw new EmailConfigurationError("Falta configurar el servidor SMTP.")
    }
    return {
        source: "PLATFORM",
        configId: null,
        transport: "smtp",
        from,
        fromEmail,
        smtp,
        enforcePublicHost: false,
    }
}

/**
 * Permisos de envío:
 * - EMAIL_ALLOWED_USERS, si está definido, funciona como allowlist.
 * - Con dominio del producto (Resend o EMAIL_FROM) cualquier usuario
 *   autenticado puede enviar con su propio replyTo.
 * - El SMTP legado de Gmail sin EMAIL_FROM sigue restringido a GMAIL_USER.
 */
export function canSendFromAccount(email: string | null | undefined): boolean {
    if (!isEmailConfigured()) return false
    if (isMockEmailTransport()) return true

    const candidate = email?.trim().toLowerCase()
    if (!candidate) return false

    const allowed = (process.env.EMAIL_ALLOWED_USERS ?? "")
        .split(",")
        .map((entry) => entry.trim().toLowerCase())
        .filter(Boolean)
    if (allowed.length > 0) return allowed.includes(candidate)

    if (getEmailTransportName() === "smtp" && !process.env.EMAIL_FROM?.trim()) {
        const account = getGmailUser()
        return Boolean(account && candidate === account)
    }

    return true
}
