import { afterEach, describe, expect, it, vi } from "vitest"
import {
    EmailDeliveryError,
    sendEmailWithResult,
} from "@/lib/email"

const ORIGINAL = { ...process.env }
const ENV_KEYS = [
    "EMAIL_TRANSPORT",
    "EMAIL_FROM",
    "EMAIL_FROM_NAME",
    "RESEND_API_KEY",
    "E2E",
    "NODE_ENV",
]

afterEach(() => {
    vi.unstubAllGlobals()
    for (const key of ENV_KEYS) {
        if (ORIGINAL[key] === undefined) delete process.env[key]
        else process.env[key] = ORIGINAL[key]
    }
})

function configureResend() {
    for (const key of ENV_KEYS) delete process.env[key]
    Reflect.set(process.env, "NODE_ENV", "test")
    process.env.EMAIL_TRANSPORT = "resend"
    process.env.RESEND_API_KEY = "re_test_123"
    process.env.EMAIL_FROM = "CRM Freelancer <hola@midominio.cl>"
}

describe("proveedor Resend", () => {
    it("envía con remitente del dominio, replyTo del usuario y adjuntos base64", async () => {
        configureResend()
        const fetchMock = vi.fn().mockResolvedValue(
            new Response(JSON.stringify({ id: "re_msg_123" }), {
                status: 200,
                headers: { "Content-Type": "application/json" },
            })
        )
        vi.stubGlobal("fetch", fetchMock)

        const result = await sendEmailWithResult({
            to: "cliente@outlook.com",
            subject: "Cotización COT-2026-001",
            text: "Adjuntamos tu cotización",
            html: "<p>Adjuntamos tu cotización</p>",
            replyTo: "freelancer@midominio.cl",
            attachments: [
                {
                    filename: "COT-2026-001.pdf",
                    content: Buffer.from("pdf-bytes"),
                    contentType: "application/pdf",
                },
            ],
        })

        expect(result).toEqual({ messageId: "re_msg_123", provider: "resend" })
        expect(fetchMock).toHaveBeenCalledTimes(1)
        const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
        expect(url).toBe("https://api.resend.com/emails")
        expect(init.method).toBe("POST")
        expect((init.headers as Record<string, string>).Authorization).toBe(
            "Bearer re_test_123"
        )
        const body = JSON.parse(String(init.body)) as Record<string, unknown>
        expect(body.from).toBe("CRM Freelancer <hola@midominio.cl>")
        expect(body.to).toEqual(["cliente@outlook.com"])
        expect(body.reply_to).toBe("freelancer@midominio.cl")
        expect(body.subject).toBe("Cotización COT-2026-001")
        expect(body.attachments).toEqual([
            {
                filename: "COT-2026-001.pdf",
                content: Buffer.from("pdf-bytes").toString("base64"),
                content_type: "application/pdf",
            },
        ])
    })

    it("traduce errores de credenciales o dominio no verificado", async () => {
        configureResend()
        vi.stubGlobal(
            "fetch",
            vi.fn().mockResolvedValue(
                new Response(
                    JSON.stringify({
                        name: "validation_error",
                        message: "The domain is not verified",
                    }),
                    { status: 403, headers: { "Content-Type": "application/json" } }
                )
            )
        )

        await expect(
            sendEmailWithResult({
                to: "cliente@gmail.com",
                subject: "Hola",
                text: "Hola",
                html: "<p>Hola</p>",
            })
        ).rejects.toBeInstanceOf(EmailDeliveryError)
        await expect(
            sendEmailWithResult({
                to: "cliente@gmail.com",
                subject: "Hola",
                text: "Hola",
                html: "<p>Hola</p>",
            })
        ).rejects.toMatchObject({
            message: "Credenciales de Resend inválidas o dominio no verificado.",
        })
    })

    it("informa error de red sin filtrar credenciales", async () => {
        configureResend()
        vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("socket hang up")))
        const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {})

        try {
            await expect(
                sendEmailWithResult({
                    to: "cliente@gmail.com",
                    subject: "Hola",
                    text: "Hola",
                    html: "<p>Hola</p>",
                })
            ).rejects.toThrow("No se pudo conectar con Resend")
            expect(consoleSpy).toHaveBeenCalledWith(
                "email_delivery_failed",
                expect.objectContaining({ provider: "resend" })
            )
        } finally {
            consoleSpy.mockRestore()
        }
    })
})
