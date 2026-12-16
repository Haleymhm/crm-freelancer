import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import bcrypt from "bcryptjs"
import { z } from "zod"
import {
    registerDeviceLimiter,
    registerIpLimiter,
    registerLimiter,
} from "@/lib/rate-limit"
import { isSameOrigin } from "@/lib/http/same-origin"
import { readJsonBody } from "@/lib/http/request"
import { sendVerificationEmail } from "@/lib/auth-email"
import { resolveDeviceId, withDeviceCookie } from "@/lib/antiabuse/device"
import {
    DISPOSABLE_DOMAIN_MESSAGE,
    isDisposableEmailDomain,
} from "@/lib/antiabuse/disposable-domains"
import { ensurePersonalWorkspaceTx } from "@/lib/workspaces/service"

const apiRegisterSchema = z.object({
    name: z.string().trim().min(2, "El nombre debe tener al menos 2 caracteres").max(100),
    email: z.string().trim().toLowerCase().email("Debe ser un correo electrónico válido").max(254),
    password: z.string().min(12, "La contraseña debe tener al menos 12 caracteres").max(128),
})

const genericMessage =
    "Si el correo es válido, el registro se completará correctamente. Revisa tu bandeja de entrada."

export async function POST(request: NextRequest) {
    const device = resolveDeviceId(request)
    const respond = (body: unknown, init?: ResponseInit) =>
        withDeviceCookie(
            NextResponse.json(body, init),
            device.deviceId,
            device.isNew
        )

    try {
        if (!isSameOrigin(request)) {
            return respond({ error: "Origen no permitido" }, { status: 403 })
        }

        const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown"

        // Tres capas: ráfaga por IP, cuota por red y cuota por dispositivo.
        const burst = await registerLimiter.limit(ip)
        if (!burst.success) {
            return respond(
                { error: "Demasiadas solicitudes. Intenta más tarde." },
                { status: 429 }
            )
        }

        const perIp = await registerIpLimiter.limit(ip)
        if (!perIp.success) {
            return respond(
                {
                    error:
                        "Se alcanzó el límite de registros desde esta red. Intenta más tarde.",
                },
                { status: 429 }
            )
        }

        const perDevice = await registerDeviceLimiter.limit(device.deviceId)
        if (!perDevice.success) {
            return respond(
                {
                    error:
                        "Se alcanzó el límite de registros desde este dispositivo. Intenta más tarde.",
                },
                { status: 429 }
            )
        }

        const bodyResult = await readJsonBody(request)
        if (!bodyResult.ok) {
            return withDeviceCookie(
                bodyResult.response,
                device.deviceId,
                device.isNew
            )
        }

        const parsed = apiRegisterSchema.safeParse(bodyResult.data)
        if (!parsed.success) {
            return respond(
                {
                    error: "Datos de registro inválidos",
                    details: parsed.error.flatten(),
                },
                { status: 400 }
            )
        }

        const { name, email, password } = parsed.data

        if (isDisposableEmailDomain(email)) {
            return respond({ error: DISPOSABLE_DOMAIN_MESSAGE }, { status: 400 })
        }

        const existingUser = await prisma.user.findUnique({
            where: { email },
            select: { id: true },
        })

        // Respuesta genérica para evitar enumeración de correos
        if (existingUser) {
            return respond({ message: genericMessage }, { status: 202 })
        }

        const hashedPassword = await bcrypt.hash(password, 12)

        // La cuenta y su workspace personal se crean en la misma transacción:
        // así ningún usuario queda sin workspace aunque falle la creación.
        const user = await prisma.$transaction(async (tx) => {
            const created = await tx.user.create({
                data: {
                    name,
                    email,
                    password: hashedPassword,
                },
                select: { id: true, email: true, name: true },
            })

            await ensurePersonalWorkspaceTx(tx, {
                id: created.id,
                name: created.name,
                email: created.email,
            })

            return created
        })

        // El registro nunca falla si el correo no está configurado o el envío
        // falla: la cuenta queda creada y la verificación es opcional por defecto.
        try {
            await sendVerificationEmail(user)
        } catch (error) {
            console.error("verification_email_failed", {
                userId: user.id,
                code: (error as { name?: string })?.name,
            })
        }

        return respond({ message: genericMessage }, { status: 202 })
    } catch (error) {
        console.error("register_failed", error)
        return respond({ error: "Error al crear el usuario" }, { status: 500 })
    }
}
