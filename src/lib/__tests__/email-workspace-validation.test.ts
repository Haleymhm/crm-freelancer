import { describe, expect, it } from "vitest"
import { workspaceEmailConfigSchema } from "@/lib/validations/workspace-email"

describe("validación de configuración de correo del workspace", () => {
    it("acepta Resend y normaliza correos y campos opcionales vacíos", () => {
        const parsed = workspaceEmailConfigSchema.safeParse({
            provider: "RESEND",
            fromEmail: "  Facturacion@Estudio.CL ",
            fromName: "",
            replyTo: "",
            apiKey: "",
            webhookSecret: "",
        })
        expect(parsed.success).toBe(true)
        if (parsed.success && parsed.data.provider === "RESEND") {
            expect(parsed.data.fromEmail).toBe("facturacion@estudio.cl")
            expect(parsed.data.fromName).toBe("")
            expect(parsed.data.replyTo).toBe("")
            expect(parsed.data.apiKey).toBe("")
        }
    })

    it("exige que el secreto del webhook empiece con whsec_", () => {
        const base = {
            provider: "RESEND",
            fromEmail: "facturacion@estudio.cl",
            apiKey: "re_key",
        }
        expect(
            workspaceEmailConfigSchema.safeParse({ ...base, webhookSecret: "whsec_abc" }).success
        ).toBe(true)
        expect(
            workspaceEmailConfigSchema.safeParse({ ...base, webhookSecret: "sin-prefijo" }).success
        ).toBe(false)
    })

    it("rechaza saltos de línea en nombre, secretos y usuario SMTP", () => {
        const cases = [
            {
                provider: "RESEND",
                fromEmail: "facturacion@estudio.cl",
                apiKey: "re_key",
                fromName: "Nombre\nInyectado",
            },
            {
                provider: "RESEND",
                fromEmail: "facturacion@estudio.cl",
                apiKey: "re_key\r\nBcc: otro@ejemplo.cl",
            },
            {
                provider: "RESEND",
                fromEmail: "facturacion@estudio.cl",
                apiKey: "re_key",
                webhookSecret: "whsec_abc\ndef",
            },
            {
                provider: "SMTP",
                fromEmail: "correo@estudio.cl",
                host: "8.8.8.8",
                port: 587,
                secure: false,
                user: "usuario\nmalo",
            },
        ]
        for (const input of cases) {
            expect(workspaceEmailConfigSchema.safeParse(input).success, JSON.stringify(input)).toBe(
                false
            )
        }
    })

    it("valida correos, largo del nombre y proveedor", () => {
        for (const input of [
            { provider: "RESEND", fromEmail: "invalido", apiKey: "re_key" },
            { provider: "RESEND", fromEmail: "a@b.cl", apiKey: "re_key", replyTo: "invalido" },
            { provider: "RESEND", fromEmail: "a@b.cl", apiKey: "re_key", fromName: "x".repeat(101) },
            { provider: "OTRO", fromEmail: "a@b.cl" },
        ]) {
            expect(workspaceEmailConfigSchema.safeParse(input).success).toBe(false)
        }
    })

    it("acepta Gmail con contraseña de aplicación opcional al actualizar", () => {
        expect(
            workspaceEmailConfigSchema.safeParse({
                provider: "GMAIL_SMTP",
                fromEmail: "facturacion@gmail.com",
                appPassword: "abcd efgh ijkl mnop",
            }).success
        ).toBe(true)
        expect(
            workspaceEmailConfigSchema.safeParse({
                provider: "GMAIL_SMTP",
                fromEmail: "facturacion@gmail.com",
                appPassword: "",
            }).success
        ).toBe(true)
    })

    it("solo permite los puertos SMTP 25, 465, 587 y 2525 y exige booleano TLS", () => {
        const base = {
            provider: "SMTP",
            fromEmail: "correo@estudio.cl",
            host: "smtp.ejemplo.cl",
            secure: false,
        }
        for (const port of [25, 465, 587, 2525]) {
            expect(workspaceEmailConfigSchema.safeParse({ ...base, port }).success).toBe(true)
        }
        for (const port of [0, 22, 80, 443, 2526, "587"]) {
            expect(workspaceEmailConfigSchema.safeParse({ ...base, port }).success).toBe(false)
        }
        expect(
            workspaceEmailConfigSchema.safeParse({ ...base, port: 587, secure: "false" }).success
        ).toBe(false)
        expect(
            workspaceEmailConfigSchema.safeParse({ ...base, port: 587, host: "   " }).success
        ).toBe(false)
    })
})
