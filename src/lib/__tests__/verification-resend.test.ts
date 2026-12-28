import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { NextRequest } from "next/server"

const mocks = vi.hoisted(() => ({
    findUnique: vi.fn(),
    sendVerificationEmail: vi.fn(),
    authEmailLimit: vi.fn(),
    resendLimit: vi.fn(),
}))

vi.mock("@/lib/prisma", () => ({
    prisma: { user: { findUnique: mocks.findUnique } },
}))

vi.mock("@/lib/auth-email", () => ({
    sendVerificationEmail: mocks.sendVerificationEmail,
}))

vi.mock("@/lib/rate-limit", () => ({
    authEmailLimiter: { limit: mocks.authEmailLimit },
    verificationResendLimiter: { limit: mocks.resendLimit },
}))

import { POST } from "@/app/api/auth/reenviar-verificacion/route"

const ORIGINAL = { ...process.env }
const GENERIC =
    "Si el correo pertenece a una cuenta pendiente de verificación, recibirás un nuevo enlace."

beforeEach(() => {
    Reflect.set(process.env, "NODE_ENV", "test")
    process.env.EMAIL_TRANSPORT = "mock"
    mocks.findUnique.mockReset()
    mocks.sendVerificationEmail.mockReset().mockResolvedValue(true)
    mocks.authEmailLimit.mockReset().mockResolvedValue({ success: true, remaining: 4 })
    mocks.resendLimit.mockReset().mockResolvedValue({ success: true, remaining: 2 })
})

afterEach(() => {
    for (const key of ["NODE_ENV", "EMAIL_TRANSPORT"]) {
        if (ORIGINAL[key] === undefined) delete process.env[key]
        else process.env[key] = ORIGINAL[key]
    }
    vi.restoreAllMocks()
})

function makeRequest(
    email: string,
    options?: { origin?: string | null; ip?: string }
) {
    const headers = new Headers({
        host: "localhost:3000",
        "content-type": "application/json",
        "x-forwarded-for": options?.ip ?? "203.0.113.10",
    })
    const origin = options?.origin === undefined ? "http://localhost:3000" : options.origin
    if (origin) headers.set("origin", origin)
    return new NextRequest("http://localhost:3000/api/auth/reenviar-verificacion", {
        method: "POST",
        headers,
        body: JSON.stringify({ email }),
    })
}

describe("POST /api/auth/reenviar-verificacion", () => {
    it("envía un nuevo enlace solo a cuentas pendientes y no verificadas", async () => {
        mocks.findUnique.mockResolvedValue({
            id: "user-1",
            email: "pendiente@ejemplo.cl",
            name: "Pendiente",
            emailVerified: null,
            suspendedAt: null,
        })

        const response = await POST(makeRequest("Pendiente@Ejemplo.cl"))
        expect(response.status).toBe(200)
        await expect(response.json()).resolves.toEqual({
            message: GENERIC,
            emailConfigured: true,
        })
        expect(mocks.findUnique).toHaveBeenCalledWith(
            expect.objectContaining({ where: { email: "pendiente@ejemplo.cl" } })
        )
        expect(mocks.sendVerificationEmail).toHaveBeenCalledWith({
            id: "user-1",
            email: "pendiente@ejemplo.cl",
            name: "Pendiente",
        })
    })

    it("responde igual para correos inexistentes, verificados o suspendidos (anti-enumeración)", async () => {
        const missing = await POST(makeRequest("nadie@ejemplo.cl"))
        expect(missing.status).toBe(200)
        await expect(missing.json()).resolves.toEqual({
            message: GENERIC,
            emailConfigured: true,
        })
        expect(mocks.sendVerificationEmail).not.toHaveBeenCalled()

        mocks.findUnique.mockResolvedValueOnce({
            id: "user-1",
            email: "verificado@ejemplo.cl",
            name: "Verificado",
            emailVerified: new Date(),
            suspendedAt: null,
        })
        const verified = await POST(makeRequest("verificado@ejemplo.cl"))
        expect(verified.status).toBe(200)
        await expect(verified.json()).resolves.toEqual({
            message: GENERIC,
            emailConfigured: true,
        })

        mocks.findUnique.mockResolvedValueOnce({
            id: "user-2",
            email: "suspendido@ejemplo.cl",
            name: "Suspendido",
            emailVerified: null,
            suspendedAt: new Date(),
        })
        const suspended = await POST(makeRequest("suspendido@ejemplo.cl"))
        expect(suspended.status).toBe(200)
        expect(mocks.sendVerificationEmail).not.toHaveBeenCalled()
    })

    it("no rompe la respuesta si el proveedor falla al reenviar", async () => {
        mocks.findUnique.mockResolvedValue({
            id: "user-1",
            email: "pendiente@ejemplo.cl",
            name: "Pendiente",
            emailVerified: null,
            suspendedAt: null,
        })
        mocks.sendVerificationEmail.mockRejectedValueOnce(new Error("smtp caido"))
        const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {})

        const response = await POST(makeRequest("pendiente@ejemplo.cl"))
        expect(response.status).toBe(200)
        await expect(response.json()).resolves.toMatchObject({ message: GENERIC })
        expect(consoleSpy).toHaveBeenCalledWith(
            "verification_resend_failed",
            expect.objectContaining({ userId: "user-1" })
        )
    })

    it("aplica rate limit por IP y por correo", async () => {
        mocks.authEmailLimit.mockResolvedValueOnce({ success: false, remaining: 0 })
        const byIp = await POST(makeRequest("pendiente@ejemplo.cl"))
        expect(byIp.status).toBe(429)
        expect(mocks.findUnique).not.toHaveBeenCalled()

        mocks.resendLimit.mockResolvedValueOnce({ success: false, remaining: 0 })
        const byEmail = await POST(makeRequest("pendiente@ejemplo.cl"))
        expect(byEmail.status).toBe(429)
        expect(mocks.findUnique).not.toHaveBeenCalled()
        expect(mocks.resendLimit).toHaveBeenCalledWith("pendiente@ejemplo.cl")
    })

    it("rechaza origen ajeno y correos inválidos", async () => {
        const crossOrigin = await POST(
            makeRequest("pendiente@ejemplo.cl", { origin: "https://evil.example" })
        )
        expect(crossOrigin.status).toBe(403)

        const invalid = await POST(makeRequest("no-es-un-correo"))
        expect(invalid.status).toBe(400)
        expect(mocks.sendVerificationEmail).not.toHaveBeenCalled()
    })
})
