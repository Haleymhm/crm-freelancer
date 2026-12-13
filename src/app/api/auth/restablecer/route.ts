import { NextRequest, NextResponse } from "next/server"
import bcrypt from "bcryptjs"
import { z } from "zod"
import { prisma } from "@/lib/prisma"
import { consumeVerificationToken } from "@/lib/auth-tokens"
import { isSameOrigin } from "@/lib/http/same-origin"
import { readJsonBody } from "@/lib/http/request"
import { authRouteLimiter } from "@/lib/rate-limit"

const schema = z.object({
    token: z.string().trim().min(32).max(256),
    password: z
        .string()
        .min(12, "La contraseña debe tener al menos 12 caracteres")
        .max(128),
})

export async function POST(request: NextRequest) {
    try {
        if (!isSameOrigin(request)) {
            return NextResponse.json({ error: "Origen no permitido" }, { status: 403 })
        }

        const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown"
        const { success } = await authRouteLimiter.limit(`reset-confirm:${ip}`)
        if (!success) {
            return NextResponse.json({ error: "Demasiadas solicitudes" }, { status: 429 })
        }

        const bodyResult = await readJsonBody(request)
        if (!bodyResult.ok) return bodyResult.response

        const parsed = schema.safeParse(bodyResult.data)
        if (!parsed.success) {
            return NextResponse.json(
                { error: "Datos inválidos", details: parsed.error.flatten() },
                { status: 400 }
            )
        }

        const userId = await consumeVerificationToken(parsed.data.token, "PASSWORD_RESET")
        if (!userId) {
            return NextResponse.json(
                { error: "El enlace es inválido o ya expiró." },
                { status: 400 }
            )
        }

        const passwordHash = await bcrypt.hash(parsed.data.password, 12)

        await prisma.$transaction([
            prisma.user.update({
                where: { id: userId },
                data: {
                    password: passwordHash,
                    // Cambiar la contraseña revoca las sesiones JWT activas.
                    tokenVersion: { increment: 1 },
                    emailVerified: new Date(),
                },
            }),
            prisma.verificationToken.deleteMany({ where: { userId } }),
        ])

        return NextResponse.json({ ok: true })
    } catch (error) {
        console.error("password_reset_failed", error)
        return NextResponse.json({ error: "No se pudo restablecer la contraseña" }, { status: 500 })
    }
}
