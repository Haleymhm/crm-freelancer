import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({
    create: vi.fn(),
    update: vi.fn(),
    findUnique: vi.fn(),
    sendEmailWithResult: vi.fn(),
}))

vi.mock("@/lib/prisma", () => ({
    prisma: {
        emailSend: {
            create: mocks.create,
            update: mocks.update,
            findUnique: mocks.findUnique,
        },
        workspaceEmailConfig: {
            findUnique: vi.fn().mockResolvedValue(null),
        },
    },
}))

vi.mock("@/lib/email/core", () => ({
    sendEmailWithResult: mocks.sendEmailWithResult,
}))

import {
    applyEmailDeliveryEvent,
    sendTrackedEmail,
} from "@/lib/email/tracking"
import { EmailDeliveryError } from "@/lib/email/types"

const ORIGINAL = { ...process.env }

beforeEach(() => {
    Reflect.set(process.env, "NODE_ENV", "test")
    process.env.EMAIL_TRANSPORT = "mock"
    mocks.create.mockReset().mockResolvedValue({ id: "send-1" })
    mocks.update.mockReset().mockResolvedValue({})
    mocks.findUnique.mockReset()
    mocks.sendEmailWithResult.mockReset()
})

afterEach(() => {
    for (const key of ["NODE_ENV", "EMAIL_TRANSPORT"]) {
        if (ORIGINAL[key] === undefined) delete process.env[key]
        else process.env[key] = ORIGINAL[key]
    }
    vi.restoreAllMocks()
})

describe("seguimiento de envíos", () => {
    it("crea el registro PENDING y lo marca SENT con el messageId del proveedor", async () => {
        mocks.sendEmailWithResult.mockResolvedValue({
            messageId: "re_123",
            provider: "resend",
        })

        const result = await sendTrackedEmail({
            userId: "user-1",
            workspaceId: "ws-1",
            kind: "quote",
            to: "cliente@ejemplo.cl",
            subject: "Cotización COT-2026-001",
            text: "Hola",
            html: "<p>Hola</p>",
        })

        expect(result).toEqual({ messageId: "re_123", provider: "resend", emailSendId: "send-1" })
        expect(mocks.create).toHaveBeenCalledWith(
            expect.objectContaining({
                data: expect.objectContaining({
                    userId: "user-1",
                    workspaceId: "ws-1",
                    kind: "quote",
                    recipient: "cliente@ejemplo.cl",
                    subject: "Cotización COT-2026-001",
                    status: "PENDING",
                }),
                select: { id: true },
            })
        )
        expect(mocks.update).toHaveBeenCalledWith({
            where: { id: "send-1" },
            data: expect.objectContaining({
                status: "SENT",
                provider: "resend",
                providerMessageId: "re_123",
                error: null,
            }),
        })
    })

    it("reutiliza el registro creado por la cuota sin duplicarlo", async () => {
        mocks.sendEmailWithResult.mockResolvedValue({
            messageId: "re_456",
            provider: "resend",
        })

        const result = await sendTrackedEmail({
            userId: "user-1",
            workspaceId: "ws-1",
            kind: "invoice",
            emailSendId: "quota-row",
            to: "cliente@ejemplo.cl",
            subject: "Factura",
            text: "Hola",
            html: "<p>Hola</p>",
        })

        expect(result.emailSendId).toBe("quota-row")
        expect(mocks.create).not.toHaveBeenCalled()
        expect(mocks.update).toHaveBeenCalledWith(
            expect.objectContaining({ where: { id: "quota-row" } })
        )
    })

    it("marca FAILED con el error cuando el proveedor rechaza el envío", async () => {
        mocks.sendEmailWithResult.mockRejectedValue(
            new EmailDeliveryError("El dominio remitente no está verificado.")
        )

        await expect(
            sendTrackedEmail({
                userId: "user-1",
                kind: "manual",
                to: "cliente@ejemplo.cl",
                subject: "Hola",
                text: "Hola",
                html: "<p>Hola</p>",
            })
        ).rejects.toBeInstanceOf(EmailDeliveryError)

        expect(mocks.update).toHaveBeenCalledWith({
            where: { id: "send-1" },
            data: expect.objectContaining({
                status: "FAILED",
                error: "El dominio remitente no está verificado.",
            }),
        })
    })
})

describe("applyEmailDeliveryEvent", () => {
    it("registra rebotes con detalle y evita retroceder estados terminales", async () => {
        const bouncedAt = new Date("2026-12-28T10:00:00.000Z")
        mocks.findUnique.mockResolvedValue({ id: "send-1", status: "DELIVERED" })

        await expect(
            applyEmailDeliveryEvent({
                providerMessageId: "re_123",
                eventType: "email.bounced",
                occurredAt: bouncedAt,
                error: "550 5.1.1 Mailbox does not exist",
            })
        ).resolves.toEqual({ matched: true, status: "BOUNCED" })

        expect(mocks.update).toHaveBeenCalledWith({
            where: { id: "send-1" },
            data: expect.objectContaining({
                status: "BOUNCED",
                lastEventType: "email.bounced",
                lastEventAt: bouncedAt,
                bouncedAt,
                error: "550 5.1.1 Mailbox does not exist",
            }),
        })

        mocks.update.mockClear()
        mocks.findUnique.mockResolvedValue({ id: "send-1", status: "COMPLAINED" })
        await applyEmailDeliveryEvent({
            providerMessageId: "re_123",
            eventType: "email.delivered",
            occurredAt: bouncedAt,
        })
        expect(mocks.update).toHaveBeenCalledWith({
            where: { id: "send-1" },
            data: expect.objectContaining({ status: "COMPLAINED" }),
        })
    })

    it("ignora eventos desconocidos o de envíos no registrados sin fallar", async () => {
        await expect(
            applyEmailDeliveryEvent({
                providerMessageId: "re_123",
                eventType: "email.opened",
                occurredAt: new Date(),
            })
        ).resolves.toEqual({ matched: false })
        expect(mocks.findUnique).not.toHaveBeenCalled()

        mocks.findUnique.mockResolvedValue(null)
        await expect(
            applyEmailDeliveryEvent({
                providerMessageId: "re_desconocido",
                eventType: "email.bounced",
                occurredAt: new Date(),
            })
        ).resolves.toEqual({ matched: false })
        expect(mocks.update).not.toHaveBeenCalled()
    })

    it("registra quejas de forma idempotente", async () => {
        const complainedAt = new Date("2026-12-28T11:00:00.000Z")
        mocks.findUnique.mockResolvedValue({ id: "send-1", status: "DELIVERED" })
        await applyEmailDeliveryEvent({
            providerMessageId: "re_123",
            eventType: "email.complained",
            occurredAt: complainedAt,
        })
        expect(mocks.update).toHaveBeenCalledWith({
            where: { id: "send-1" },
            data: expect.objectContaining({
                status: "COMPLAINED",
                complainedAt,
                lastEventType: "email.complained",
            }),
        })
    })
})
