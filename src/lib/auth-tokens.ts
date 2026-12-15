import "server-only"
import { createHash, randomBytes } from "node:crypto"
import type { VerificationTokenType } from "@prisma/client"
import { prisma } from "@/lib/prisma"

const TOKEN_TTL_MS: Record<VerificationTokenType, number> = {
    EMAIL_VERIFICATION: 24 * 60 * 60 * 1000,
    PASSWORD_RESET: 60 * 60 * 1000,
}

export function hashToken(rawToken: string): string {
    return createHash("sha256").update(rawToken).digest("hex")
}

/**
 * Crea un token de un solo uso y devuelve el valor en claro (solo se envía por
 * correo). En base de datos únicamente queda el hash. Invalida los tokens
 * anteriores del mismo tipo para el usuario.
 */
export async function createVerificationToken(
    userId: string,
    type: VerificationTokenType
): Promise<string> {
    const rawToken = randomBytes(32).toString("hex")
    const tokenHash = hashToken(rawToken)

    await prisma.$transaction([
        // Invalida tokens anteriores del mismo usuario/tipo y limpia expirados.
        prisma.verificationToken.deleteMany({
            where: {
                OR: [
                    { userId, type, usedAt: null },
                    { expiresAt: { lt: new Date() } },
                ],
            },
        }),
        prisma.verificationToken.create({
            data: {
                userId,
                type,
                tokenHash,
                expiresAt: new Date(Date.now() + TOKEN_TTL_MS[type]),
            },
        }),
    ])

    return rawToken
}

/**
 * Consume el token de forma atómica: solo el primer intento válido lo marca
 * como usado. Devuelve el userId asociado o null.
 */
export async function consumeVerificationToken(
    rawToken: string | null | undefined,
    type: VerificationTokenType
): Promise<string | null> {
    if (!rawToken || rawToken.length < 32 || rawToken.length > 256) return null

    const tokenHash = hashToken(rawToken)
    const token = await prisma.verificationToken.findUnique({
        where: { tokenHash },
        select: { id: true, userId: true, type: true, expiresAt: true, usedAt: true },
    })

    if (!token || token.type !== type || token.usedAt) return null
    if (token.expiresAt.getTime() < Date.now()) return null

    const consumed = await prisma.verificationToken.updateMany({
        where: { id: token.id, usedAt: null },
        data: { usedAt: new Date() },
    })

    return consumed.count === 1 ? token.userId : null
}
