import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { prisma } from "@/lib/prisma"
import { isSameOrigin } from "@/lib/http/same-origin"
import { readJsonBody } from "@/lib/http/request"
import {
    authEmailLimiter,
    verificationResendLimiter,
} from "@/lib/rate-limit"
import { isEmailConfigured } from "@/lib/email"
import { sendVerificationEmail } from "@/lib/auth-email"

const schema = z.object({
    email: z.string().trim().toLowerCase().email().max(254),
})

const genericMessage =
    "Si el correo pertenece a una cuenta pendiente de verificación, recibirás un nuevo enlace."

export async function POST(request: NextRequest) {
    try {
        if (!isSameOrigin(request)) {
            return NextResponse.json({ error: "Origen no permitido" }, { status: 403 })
        }

        const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown"
        const ipLimit = await authEmailLimiter.limit(`verify-resend:${ip}`)
        if (!ipLimit.success) {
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

        const emailLimit = await verificationResendLimiter.limit(parsed.data.email)
        if (!emailLimit.success) {
            return NextResponse.json(
                { error: "Demasiadas solicitudes para este correo. Intenta más tarde." },
                { status: 429 }
            )
        }

        const user = await prisma.user.findUnique({
            where: { email: parsed.data.email },
            select: {
                id: true,
                email: true,
                name: true,
                emailVerified: true,
                suspendedAt: true,
            },
        })

        if (
            user &&
            !user.emailVerified &&
            !user.suspendedAt &&
            isEmailConfigured()
        ) {
            try {
                await sendVerificationEmail({
                    id: user.id,
                    email: user.email,
                    name: user.name,
                })
            } catch (error) {
                console.error("verification_resend_failed", {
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
        console.error("verification_resend_request_failed", error)
        return NextResponse.json(
            { error: "No se pudo procesar la solicitud" },
            { status: 500 }
        )
    }
}
