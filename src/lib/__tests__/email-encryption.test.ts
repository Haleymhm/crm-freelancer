import { describe, expect, it } from "vitest"
import {
    decryptSecret,
    EmailConfigEncryptionError,
    encryptSecret,
    isEmailConfigEncryptionConfigured,
} from "@/lib/email/encryption"

const KEY = Buffer.alloc(32, 7).toString("base64")
const OTHER_KEY = Buffer.alloc(32, 9).toString("base64")

describe("cifrado de secretos de correo", () => {
    it("cifra y descifra con AES-256-GCM usando sobre versionado", () => {
        const envelope = encryptSecret("re_secreto_123", { EMAIL_CONFIG_ENCRYPTION_KEY: KEY })
        const parts = envelope.split(":")
        expect(parts).toHaveLength(4)
        expect(parts[0]).toBe("v1")
        expect(Buffer.from(parts[1], "base64")).toHaveLength(12)
        expect(Buffer.from(parts[2], "base64")).toHaveLength(16)
        expect(envelope).not.toContain("re_secreto_123")
        expect(decryptSecret(envelope, { EMAIL_CONFIG_ENCRYPTION_KEY: KEY })).toBe(
            "re_secreto_123"
        )
    })

    it("genera un IV aleatorio distinto en cada cifrado", () => {
        const env = { EMAIL_CONFIG_ENCRYPTION_KEY: KEY }
        const first = encryptSecret("mismo-secreto", env)
        const second = encryptSecret("mismo-secreto", env)
        expect(first).not.toBe(second)
        expect(first.split(":")[1]).not.toBe(second.split(":")[1])
        expect(decryptSecret(first, env)).toBe("mismo-secreto")
        expect(decryptSecret(second, env)).toBe("mismo-secreto")
    })

    it("soporta unicode y secretos con dos puntos", () => {
        const env = { EMAIL_CONFIG_ENCRYPTION_KEY: KEY }
        const plaintext = "contraseña:ñandú:🔐"
        expect(decryptSecret(encryptSecret(plaintext, env), env)).toBe(plaintext)
    })

    it("rechaza claves ausentes, inválidas o de longitud incorrecta", () => {
        expect(
            isEmailConfigEncryptionConfigured({ EMAIL_CONFIG_ENCRYPTION_KEY: KEY })
        ).toBe(true)
        expect(isEmailConfigEncryptionConfigured({})).toBe(false)
        expect(
            isEmailConfigEncryptionConfigured({
                EMAIL_CONFIG_ENCRYPTION_KEY: "no-es-base64!!!",
            })
        ).toBe(false)
        expect(
            isEmailConfigEncryptionConfigured({
                EMAIL_CONFIG_ENCRYPTION_KEY: Buffer.alloc(16, 1).toString("base64"),
            })
        ).toBe(false)

        for (const env of [
            {},
            { EMAIL_CONFIG_ENCRYPTION_KEY: "no-es-base64!!!" },
            { EMAIL_CONFIG_ENCRYPTION_KEY: Buffer.alloc(16, 1).toString("base64") },
            { EMAIL_CONFIG_ENCRYPTION_KEY: Buffer.alloc(33, 1).toString("base64") },
        ]) {
            expect(() => encryptSecret("secreto", env)).toThrow(
                EmailConfigEncryptionError
            )
            expect(() => decryptSecret("v1:aaaa:bbbb:cccc", env)).toThrow(
                EmailConfigEncryptionError
            )
        }
    })

    it("rechaza secreto vacío al cifrar", () => {
        expect(() =>
            encryptSecret("", { EMAIL_CONFIG_ENCRYPTION_KEY: KEY })
        ).toThrow(EmailConfigEncryptionError)
    })

    it("rechaza sobres alterados, versión desconocida o clave incorrecta", () => {
        const env = { EMAIL_CONFIG_ENCRYPTION_KEY: KEY }
        const envelope = encryptSecret("secreto-original", env)
        const [version, iv, tag, ciphertext] = envelope.split(":")

        const tamperedCipher = Buffer.from(ciphertext, "base64")
        tamperedCipher[0] ^= 0xff
        const tamperedTag = Buffer.from(tag, "base64")
        tamperedTag[0] ^= 0xff

        for (const bad of [
            [version, iv, tag, tamperedCipher.toString("base64")].join(":"),
            [version, iv, tamperedTag.toString("base64"), ciphertext].join(":"),
            ["v2", iv, tag, ciphertext].join(":"),
            "v1:incompleto",
            "",
        ]) {
            expect(() => decryptSecret(bad, env)).toThrow(EmailConfigEncryptionError)
        }

        expect(() =>
            decryptSecret(envelope, { EMAIL_CONFIG_ENCRYPTION_KEY: OTHER_KEY })
        ).toThrow(EmailConfigEncryptionError)
    })
})
