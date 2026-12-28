import "server-only"
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto"

/**
 * Cifrado de secretos de configuración de correo por workspace.
 *
 * Algoritmo: AES-256-GCM. La clave se lee de EMAIL_CONFIG_ENCRYPTION_KEY
 * (32 bytes en base64) y cada secreto se guarda con un IV aleatorio de 12
 * bytes en un sobre versionado:
 *
 *   v1:<iv_base64>:<authTag_base64>:<ciphertext_base64>
 *
 * Los mensajes de error son siempre genéricos para no filtrar secretos ni
 * detalles internos.
 */

export const EMAIL_CONFIG_ENCRYPTION_KEY_ENV = "EMAIL_CONFIG_ENCRYPTION_KEY"

export class EmailConfigEncryptionError extends Error {
    constructor(message: string) {
        super(message)
        this.name = "EmailConfigEncryptionError"
    }
}

const BASE64_RE = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/
const ENVELOPE_VERSION = "v1"
const IV_BYTES = 12
const AUTH_TAG_BYTES = 16
const KEY_BYTES = 32

function parseKey(raw: string | undefined): Buffer {
    const value = raw?.trim()
    if (!value) {
        throw new EmailConfigEncryptionError(
            "El cifrado de configuración de correo no está configurado en el servidor."
        )
    }
    if (!BASE64_RE.test(value)) {
        throw new EmailConfigEncryptionError(
            "La clave de cifrado de correo no es válida."
        )
    }
    const key = Buffer.from(value, "base64")
    if (key.length !== KEY_BYTES) {
        throw new EmailConfigEncryptionError(
            "La clave de cifrado de correo no es válida."
        )
    }
    return key
}

/** Indica si existe una clave de cifrado válida en el entorno. */
export function isEmailConfigEncryptionConfigured(
    env: Record<string, string | undefined> = process.env
): boolean {
    try {
        parseKey(env[EMAIL_CONFIG_ENCRYPTION_KEY_ENV])
        return true
    } catch {
        return false
    }
}

/** Cifra un secreto en claro y devuelve el sobre versionado. */
export function encryptSecret(
    plaintext: string,
    env: Record<string, string | undefined> = process.env
): string {
    if (typeof plaintext !== "string" || plaintext.length === 0) {
        throw new EmailConfigEncryptionError("El secreto está vacío.")
    }
    const key = parseKey(env[EMAIL_CONFIG_ENCRYPTION_KEY_ENV])
    const iv = randomBytes(IV_BYTES)
    const cipher = createCipheriv("aes-256-gcm", key, iv)
    const ciphertext = Buffer.concat([
        cipher.update(plaintext, "utf8"),
        cipher.final(),
    ])
    const authTag = cipher.getAuthTag()
    return [
        ENVELOPE_VERSION,
        iv.toString("base64"),
        authTag.toString("base64"),
        ciphertext.toString("base64"),
    ].join(":")
}

/** Descifra un sobre versionado. Rechaza formato o autenticación inválidos. */
export function decryptSecret(
    envelope: string,
    env: Record<string, string | undefined> = process.env
): string {
    const key = parseKey(env[EMAIL_CONFIG_ENCRYPTION_KEY_ENV])
    if (typeof envelope !== "string") {
        throw new EmailConfigEncryptionError("El secreto cifrado no es válido.")
    }
    const parts = envelope.split(":")
    if (parts.length !== 4 || parts[0] !== ENVELOPE_VERSION) {
        throw new EmailConfigEncryptionError("El secreto cifrado no es válido.")
    }
    const [, ivRaw, tagRaw, ciphertextRaw] = parts
    if (
        !BASE64_RE.test(ivRaw) ||
        !BASE64_RE.test(tagRaw) ||
        !BASE64_RE.test(ciphertextRaw)
    ) {
        throw new EmailConfigEncryptionError("El secreto cifrado no es válido.")
    }
    const iv = Buffer.from(ivRaw, "base64")
    const tag = Buffer.from(tagRaw, "base64")
    const ciphertext = Buffer.from(ciphertextRaw, "base64")
    if (iv.length !== IV_BYTES || tag.length !== AUTH_TAG_BYTES) {
        throw new EmailConfigEncryptionError("El secreto cifrado no es válido.")
    }
    try {
        const decipher = createDecipheriv("aes-256-gcm", key, iv)
        decipher.setAuthTag(tag)
        return Buffer.concat([
            decipher.update(ciphertext),
            decipher.final(),
        ]).toString("utf8")
    } catch {
        throw new EmailConfigEncryptionError("El secreto cifrado no es válido.")
    }
}
