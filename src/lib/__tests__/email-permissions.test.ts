import { afterEach, describe, expect, it } from "vitest"
import {
    canSendFromAccount,
    getEmailFrom,
    getEmailFromAddress,
    getEmailTransportName,
    getActiveEmailTransport,
    isEmailConfigured,
    sendEmail,
} from "@/lib/email"

const ORIGINAL = { ...process.env }
const ENV_KEYS = [
    "GMAIL_USER",
    "GMAIL_APP_PASSWORD",
    "EMAIL_ALLOWED_USERS",
    "EMAIL_TRANSPORT",
    "EMAIL_FROM",
    "EMAIL_FROM_NAME",
    "RESEND_API_KEY",
    "SMTP_HOST",
    "SMTP_PORT",
    "SMTP_USER",
    "SMTP_PASSWORD",
    "SMTP_SECURE",
    "E2E",
    "NODE_ENV",
]

afterEach(() => {
    for (const key of ENV_KEYS) {
        if (ORIGINAL[key] === undefined) delete process.env[key]
        else process.env[key] = ORIGINAL[key]
    }
})

function cleanEmailEnv() {
    for (const key of ENV_KEYS) delete process.env[key]
    Reflect.set(process.env, "NODE_ENV", "test")
}

describe("selección de proveedor", () => {
    it("requiere usuario y contraseña de aplicación en el SMTP legado", () => {
        cleanEmailEnv()
        expect(isEmailConfigured()).toBe(false)

        process.env.GMAIL_USER = "crm@gmail.com"
        process.env.GMAIL_APP_PASSWORD = "abcd efgh ijkl mnop"
        expect(isEmailConfigured()).toBe(true)
        expect(getActiveEmailTransport()).toBe("smtp")
        expect(getEmailFrom()).toBe("CRM Freelancer <crm@gmail.com>")
    })

    it("selecciona Resend con EMAIL_TRANSPORT, RESEND_API_KEY y EMAIL_FROM", () => {
        cleanEmailEnv()
        process.env.EMAIL_TRANSPORT = "resend"
        expect(isEmailConfigured()).toBe(false)

        process.env.RESEND_API_KEY = "re_test_123"
        process.env.EMAIL_FROM = "hola@midominio.cl"
        process.env.EMAIL_FROM_NAME = "Mi CRM"
        expect(getEmailTransportName()).toBe("resend")
        expect(getActiveEmailTransport()).toBe("resend")
        expect(isEmailConfigured()).toBe(true)
        expect(getEmailFrom()).toBe("Mi CRM <hola@midominio.cl>")
        expect(getEmailFromAddress()).toBe("hola@midominio.cl")
    })

    it("acepta EMAIL_FROM con nombre visible", () => {
        cleanEmailEnv()
        process.env.EMAIL_TRANSPORT = "resend"
        process.env.RESEND_API_KEY = "re_test_123"
        process.env.EMAIL_FROM = "Soporte <hola@midominio.cl>"
        expect(getEmailFrom()).toBe("Soporte <hola@midominio.cl>")
        expect(getEmailFromAddress()).toBe("hola@midominio.cl")
    })

    it("selecciona SMTP genérico sin depender de Gmail", () => {
        cleanEmailEnv()
        process.env.EMAIL_TRANSPORT = "smtp"
        process.env.SMTP_HOST = "smtp.midominio.cl"
        process.env.SMTP_PORT = "587"
        process.env.SMTP_USER = "correo@midominio.cl"
        process.env.SMTP_PASSWORD = "secreto"
        process.env.EMAIL_FROM = "CRM <hola@midominio.cl>"
        expect(getActiveEmailTransport()).toBe("smtp")
        expect(isEmailConfigured()).toBe(true)
    })

    it("rechaza un EMAIL_TRANSPORT desconocido", () => {
        cleanEmailEnv()
        process.env.EMAIL_TRANSPORT = "paloma"
        process.env.RESEND_API_KEY = "re_test_123"
        process.env.EMAIL_FROM = "hola@midominio.cl"
        expect(getEmailTransportName()).toBe("invalid")
        expect(isEmailConfigured()).toBe(false)
    })
})

describe("transporte de correo simulado", () => {
    it("funciona en desarrollo/test con EMAIL_TRANSPORT=mock", async () => {
        cleanEmailEnv()
        delete process.env.GMAIL_USER
        delete process.env.GMAIL_APP_PASSWORD
        process.env.EMAIL_TRANSPORT = "mock"

        expect(isEmailConfigured()).toBe(true)
        expect(canSendFromAccount("dev@example.invalid")).toBe(true)

        const messageId = await sendEmail({
            to: "dev@example.invalid",
            subject: "Prueba mock",
            text: "Prueba",
            html: "<p>Prueba</p>",
        })
        expect(messageId).toMatch(/^e2e-.+@example\.invalid$/)
    })

    it("en producción exige E2E=true para permitir mock", async () => {
        cleanEmailEnv()
        Reflect.set(process.env, "NODE_ENV", "production")
        process.env.EMAIL_TRANSPORT = "mock"

        expect(isEmailConfigured()).toBe(false)
        expect(canSendFromAccount("e2e@example.invalid")).toBe(false)

        process.env.E2E = "true"
        expect(isEmailConfigured()).toBe(true)
        expect(canSendFromAccount("e2e@example.invalid")).toBe(true)
    })
})

describe("canSendFromAccount", () => {
    it("con dominio del producto permite a usuarios autenticados con su replyTo", () => {
        cleanEmailEnv()
        process.env.EMAIL_TRANSPORT = "resend"
        process.env.RESEND_API_KEY = "re_test_123"
        process.env.EMAIL_FROM = "hola@midominio.cl"

        expect(canSendFromAccount("freelancer@cliente.cl")).toBe(true)
        expect(canSendFromAccount("otro@ejemplo.cl")).toBe(true)
        expect(canSendFromAccount(null)).toBe(false)
        expect(canSendFromAccount("")).toBe(false)
    })

    it("respeta EMAIL_ALLOWED_USERS cuando está definido", () => {
        cleanEmailEnv()
        process.env.EMAIL_TRANSPORT = "resend"
        process.env.RESEND_API_KEY = "re_test_123"
        process.env.EMAIL_FROM = "hola@midominio.cl"
        process.env.EMAIL_ALLOWED_USERS = "owner@example.com, Otro@Example.com"

        expect(canSendFromAccount("owner@example.com")).toBe(true)
        expect(canSendFromAccount("otro@example.com")).toBe(true)
        expect(canSendFromAccount("tercero@example.com")).toBe(false)
    })

    it("mantiene restringido el SMTP legado de Gmail sin EMAIL_FROM", () => {
        cleanEmailEnv()
        process.env.GMAIL_USER = "crm@gmail.com"
        process.env.GMAIL_APP_PASSWORD = "abcd efgh ijkl mnop"
        delete process.env.EMAIL_ALLOWED_USERS

        expect(canSendFromAccount("crm@gmail.com")).toBe(true)
        expect(canSendFromAccount("CRM@GMAIL.COM")).toBe(true)
        expect(canSendFromAccount("otro@gmail.com")).toBe(false)
        expect(canSendFromAccount(null)).toBe(false)
    })

    it("no permite enviar si el transporte no está configurado", () => {
        cleanEmailEnv()
        expect(canSendFromAccount("persona@ejemplo.cl")).toBe(false)
    })
})
