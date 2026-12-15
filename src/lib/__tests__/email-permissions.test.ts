import { afterEach, describe, expect, it } from "vitest"
import { canSendFromAccount, isEmailConfigured, sendEmail } from "@/lib/email"

const ORIGINAL = { ...process.env }

afterEach(() => {
    for (const key of [
        "GMAIL_USER",
        "GMAIL_APP_PASSWORD",
        "EMAIL_ALLOWED_USERS",
        "E2E",
        "EMAIL_TRANSPORT",
    ]) {
        if (ORIGINAL[key] === undefined) delete process.env[key]
        else process.env[key] = ORIGINAL[key]
    }
})

describe("isEmailConfigured", () => {
    it("requiere usuario y contraseña de aplicación", () => {
        delete process.env.GMAIL_USER
        delete process.env.GMAIL_APP_PASSWORD
        expect(isEmailConfigured()).toBe(false)

        process.env.GMAIL_USER = "crm@gmail.com"
        process.env.GMAIL_APP_PASSWORD = "abcd efgh ijkl mnop"
        expect(isEmailConfigured()).toBe(true)
    })
})

describe("transporte de correo simulado para E2E", () => {
    it("solo se habilita con E2E=true y EMAIL_TRANSPORT=mock", async () => {
        delete process.env.GMAIL_USER
        delete process.env.GMAIL_APP_PASSWORD
        process.env.EMAIL_TRANSPORT = "mock"

        expect(isEmailConfigured()).toBe(false)
        expect(canSendFromAccount("e2e@example.invalid")).toBe(false)

        process.env.E2E = "true"
        expect(isEmailConfigured()).toBe(true)
        expect(canSendFromAccount("e2e@example.invalid")).toBe(true)

        const messageId = await sendEmail({
            to: "e2e@example.invalid",
            subject: "Prueba E2E",
            text: "Prueba",
            html: "<p>Prueba</p>",
        })
        expect(messageId).toMatch(/^e2e-.+@example\.invalid$/)
    })
})

describe("canSendFromAccount", () => {
    it("solo permite la cuenta configurada si no hay lista", () => {
        process.env.GMAIL_USER = "crm@gmail.com"
        delete process.env.EMAIL_ALLOWED_USERS

        expect(canSendFromAccount("crm@gmail.com")).toBe(true)
        expect(canSendFromAccount("CRM@GMAIL.COM")).toBe(true)
        expect(canSendFromAccount("otro@gmail.com")).toBe(false)
        expect(canSendFromAccount(null)).toBe(false)
    })

    it("respeta la lista de cuentas permitidas", () => {
        process.env.GMAIL_USER = "crm@gmail.com"
        process.env.EMAIL_ALLOWED_USERS = "owner@example.com, Otro@Example.com"

        expect(canSendFromAccount("owner@example.com")).toBe(true)
        expect(canSendFromAccount("otro@example.com")).toBe(true)
        expect(canSendFromAccount("crm@gmail.com")).toBe(false)
    })
})
