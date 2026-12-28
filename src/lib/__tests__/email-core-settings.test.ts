import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({
    createTransport: vi.fn(),
    sendMail: vi.fn(),
    verify: vi.fn(),
}))

vi.mock("nodemailer", () => ({
    default: {
        createTransport: mocks.createTransport,
    },
}))

import { sendEmailWithResult, verifyEmailConnection } from "@/lib/email/core"
import {
    EmailDeliveryError,
    type ResolvedEmailSettings,
} from "@/lib/email/types"

const RESEND_SETTINGS: ResolvedEmailSettings = {
    source: "WORKSPACE",
    configId: "cfg-1",
    transport: "resend",
    apiKey: "re_workspace_key",
    from: "Estudio Uno <facturacion@estudio.cl>",
    fromEmail: "facturacion@estudio.cl",
    replyTo: "respuestas@estudio.cl",
}

function smtpSettings(overrides: Partial<{ host: string; port: number; secure: boolean }> = {}): ResolvedEmailSettings {
    return {
        source: "WORKSPACE",
        configId: "cfg-1",
        transport: "smtp",
        from: "Estudio Uno <facturacion@estudio.cl>",
        fromEmail: "facturacion@estudio.cl",
        replyTo: "respuestas@estudio.cl",
        enforcePublicHost: true,
        smtp: {
            host: overrides.host ?? "8.8.8.8",
            port: overrides.port ?? 587,
            secure: overrides.secure ?? false,
            user: "facturacion@estudio.cl",
            pass: "smtp-secreto",
        },
    }
}

beforeEach(() => {
    mocks.sendMail.mockReset().mockResolvedValue({ messageId: "<smtp-1@estudio.cl>" })
    mocks.verify.mockReset().mockResolvedValue(true)
    mocks.createTransport.mockReset().mockReturnValue({
        sendMail: mocks.sendMail,
        verify: mocks.verify,
    })
})

afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
})

describe("envío con configuración resuelta", () => {
    it("Resend usa la API key, el remitente y el replyTo de la configuración", async () => {
        const fetchMock = vi.fn().mockResolvedValue(
            new Response(JSON.stringify({ id: "re_ws_msg" }), {
                status: 200,
                headers: { "Content-Type": "application/json" },
            })
        )
        vi.stubGlobal("fetch", fetchMock)

        const result = await sendEmailWithResult(
            {
                to: "cliente@ejemplo.cl",
                subject: "Cotización",
                text: "Hola",
                html: "<p>Hola</p>",
                replyTo: "replyto@override.cl",
            },
            RESEND_SETTINGS
        )

        expect(result).toEqual({ messageId: "re_ws_msg", provider: "resend" })
        const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
        expect(url).toBe("https://api.resend.com/emails")
        expect((init.headers as Record<string, string>).Authorization).toBe(
            "Bearer re_workspace_key"
        )
        const body = JSON.parse(String(init.body)) as Record<string, unknown>
        expect(body.from).toBe("Estudio Uno <facturacion@estudio.cl>")
        expect(body.reply_to).toBe("replyto@override.cl")
    })

    it("verifica la conexión Resend con la API key del workspace", async () => {
        const fetchMock = vi.fn().mockResolvedValue(
            new Response(JSON.stringify({ data: [] }), { status: 200 })
        )
        vi.stubGlobal("fetch", fetchMock)
        await verifyEmailConnection(RESEND_SETTINGS)
        const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
        expect(url).toBe("https://api.resend.com/domains")
        expect((init.headers as Record<string, string>).Authorization).toBe(
            "Bearer re_workspace_key"
        )
    })

    it("SMTP usa TLS directo o STARTTLS obligatorio y mapea remitente, replyTo y adjuntos", async () => {
        const result = await sendEmailWithResult(
            {
                to: "cliente@ejemplo.cl",
                subject: "Factura",
                text: "Hola",
                html: "<p>Hola</p>",
                replyTo: "respuestas@estudio.cl",
                attachments: [
                    {
                        filename: "FAC-1.pdf",
                        content: Buffer.from("pdf"),
                        contentType: "application/pdf",
                    },
                ],
            },
            smtpSettings({ port: 587, secure: false })
        )

        expect(result).toEqual({ messageId: "<smtp-1@estudio.cl>", provider: "smtp" })
        expect(mocks.createTransport).toHaveBeenCalledWith(
            expect.objectContaining({
                host: "8.8.8.8",
                port: 587,
                secure: false,
                requireTLS: true,
                tls: { servername: "8.8.8.8", rejectUnauthorized: true },
                auth: { user: "facturacion@estudio.cl", pass: "smtp-secreto" },
                connectionTimeout: 10_000,
                greetingTimeout: 10_000,
                socketTimeout: 15_000,
            })
        )
        expect(mocks.sendMail).toHaveBeenCalledWith(
            expect.objectContaining({
                from: "Estudio Uno <facturacion@estudio.cl>",
                to: "cliente@ejemplo.cl",
                subject: "Factura",
                replyTo: "respuestas@estudio.cl",
                attachments: [
                    expect.objectContaining({
                        filename: "FAC-1.pdf",
                        contentType: "application/pdf",
                    }),
                ],
            })
        )

        mocks.createTransport.mockClear()
        await sendEmailWithResult(
            { to: "cliente@ejemplo.cl", subject: "Hola", text: "Hola", html: "<p>Hola</p>" },
            smtpSettings({ port: 465, secure: true })
        )
        expect(mocks.createTransport).toHaveBeenCalledWith(
            expect.objectContaining({
                port: 465,
                secure: true,
                requireTLS: false,
            })
        )
    })

    it("rechaza hosts SMTP privados antes de crear el transporte", async () => {
        await expect(
            sendEmailWithResult(
                { to: "cliente@ejemplo.cl", subject: "Hola", text: "Hola", html: "<p>Hola</p>" },
                smtpSettings({ host: "127.0.0.1" })
            )
        ).rejects.toBeInstanceOf(EmailDeliveryError)
        expect(mocks.createTransport).not.toHaveBeenCalled()
        expect(mocks.sendMail).not.toHaveBeenCalled()
    })

    it("verifica la conexión SMTP del workspace", async () => {
        await verifyEmailConnection(smtpSettings())
        expect(mocks.createTransport).toHaveBeenCalled()
        expect(mocks.verify).toHaveBeenCalledTimes(1)
    })
})
