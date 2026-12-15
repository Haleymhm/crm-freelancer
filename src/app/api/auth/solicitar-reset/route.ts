import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { prisma } from "@/lib/prisma"
import { isSameOrigin } from "@/lib/http/same-origin"
import { readJsonBody } from "@/lib/http/request"
import { authEmailLimiter } from "@/lib/rate-limit"
import { isEmailConfigured } from "@/lib/email"
import { sendPasswordResetEmail } from "@/lib/auth-email"

const schema = z.object({
    email: z.string().trim().toLowerCase().email().max(254),
})

const genericMessage =
    "Si el correo está registrado, recibirás un enlace para restablecer tu contraseña."

export async function POST(request: NextRequest) {
    try {
        if (!isSameOrigin(request)) {
            return NextResponse.json({ error: "Origen no permitido" }, { status: 403 })
        }

        const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown"
        const { success } = await authEmailLimiter.limit(`reset:${ip}`)
        if (!success) {
            return NextResponse.json({ error: "Demasiadas solicitudes" }, { status: 429 })
        }

        const bodyResult = await readJsonBody(request)
        if (!bodyResult.ok) return bodyResult.response

        const parsed = schema.safeParse(bodyResult.data)
        if (!parsed.success) {
            return NextResponse.json(
                { error: "Correo electrónico inválido" },
                { status: 400 }
            )
        }

        const user = await prisma.user.findUnique({
            where: { email: parsed.data.email },
            select: { id: true, email: true, name: true },
        })

        if (user && isEmailConfigured()) {
            try {
                await sendPasswordResetEmail(user)
            } catch (error) {
                console.error("password_reset_email_failed", {
                    userId: user.id,
                    code: (error as { name?: string })?.name,
                })
            }
        }

        return NextResponse.json({
            message: genericMessage,
            emailConfigured: isEmailConfigured(),
        })
    } catch (error) {
        console.error("password_reset_request_failed", error)
        return NextResponse.json({ error: "No se pudo procesar la solicitud" }, { status: 500 })
    }
}
