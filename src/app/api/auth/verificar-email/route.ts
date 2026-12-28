import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { prisma } from "@/lib/prisma"
import { consumeVerificationToken } from "@/lib/auth-tokens"
import { isSameOrigin } from "@/lib/http/same-origin"
import { readJsonBody } from "@/lib/http/request"
import { authRouteLimiter } from "@/lib/rate-limit"
import { sendWelcomeEmail } from "@/lib/auth-email"

const schema = z.object({ token: z.string().trim().min(32).max(256) })

export async function POST(request: NextRequest) {
    try {
        if (!isSameOrigin(request)) {
            return NextResponse.json({ error: "Origen no permitido" }, { status: 403 })
        }

        const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown"
        const { success } = await authRouteLimiter.limit(`verify:${ip}`)
        if (!success) {
            return NextResponse.json({ error: "Demasiadas solicitudes" }, { status: 429 })
        }

        const bodyResult = await readJsonBody(request)
        if (!bodyResult.ok) return bodyResult.response

        const parsed = schema.safeParse(bodyResult.data)
        if (!parsed.success) {
            return NextResponse.json({ error: "Token inválido" }, { status: 400 })
        }

        const userId = await consumeVerificationToken(parsed.data.token, "EMAIL_VERIFICATION")
        if (!userId) {
            return NextResponse.json(
                { error: "El enlace es inválido o ya expiró." },
                { status: 400 }
            )
        }

        const user = await prisma.user.update({
            where: { id: userId },
            data: { emailVerified: new Date() },
            select: { id: true, email: true, name: true },
        })

        // La bienvenida es best-effort: si el proveedor falla, la cuenta ya
        // quedó verificada y el flujo no se rompe.
        try {
            await sendWelcomeEmail(user)
        } catch (error) {
            console.error("welcome_email_failed", {
                userId: user.id,
                code: (error as { name?: string })?.name,
            })
        }

        return NextResponse.json({ ok: true })
    } catch (error) {
        console.error("email_verification_failed", error)
        return NextResponse.json({ error: "No se pudo verificar el correo" }, { status: 500 })
    }
}
