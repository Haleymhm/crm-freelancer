import "server-only"
import NextAuth, { CredentialsSignin } from "next-auth"
import Credentials from "next-auth/providers/credentials"
import { prisma } from "@/lib/prisma"
import bcrypt from "bcryptjs"
import { loginLimiter, loginLockout } from "@/lib/rate-limit"
import { isE2eMode } from "@/lib/e2e-mode"
import type { JWT } from "next-auth/jwt"
import type { ImpersonationSessionInfo } from "@/types/next-auth"

const authSecret = process.env.AUTH_SECRET
if (process.env.NODE_ENV === "production" && (!authSecret || authSecret.length < 32)) {
    throw new Error("AUTH_SECRET debe tener al menos 32 caracteres")
}

const isProduction = process.env.NODE_ENV === "production"
// En producción la verificación es obligatoria por defecto; solo puede
// desactivarse explícitamente con REQUIRE_EMAIL_VERIFICATION=false.
const requireEmailVerification = isProduction
    ? process.env.REQUIRE_EMAIL_VERIFICATION !== "false"
    : process.env.REQUIRE_EMAIL_VERIFICATION === "true"

class EmailNotVerifiedError extends CredentialsSignin {
    code = "email_not_verified"
}

// Hash de relleno para igualar el tiempo de respuesta cuando el usuario no
// existe (evita enumeración por timing). Se precalcula para no bloquear el
// arranque del servidor.
const dummyPasswordHash = "$2a$12$JzcHurjLDRykZMjslp6Cz.KGr1rpbLwBKcm5MApU5VZHdnyUA7X16"

// Revalidar la versión del token cada 5 minutos para revocar sesiones tras un
// cambio de contraseña (R-20).
const TOKEN_VERSION_CHECK_MS = 5 * 60 * 1000

function activeImpersonation(token: JWT): ImpersonationSessionInfo | null {
    const impersonation = token.impersonation as
        | ImpersonationSessionInfo
        | null
        | undefined

    if (impersonation && impersonation.expiresAt > Date.now()) {
        return impersonation
    }
    return null
}

export const { handlers, auth, signIn, signOut, unstable_update } = NextAuth({
    secret: authSecret,
    trustHost: true,
    session: {
        strategy: "jwt",
        maxAge: 8 * 60 * 60,
        updateAge: 15 * 60,
    },
    cookies: {
        sessionToken: {
            name: isProduction ? "__Host-authjs.session-token" : "authjs.session-token",
            options: {
                httpOnly: true,
                sameSite: "lax",
                path: "/",
                secure: isProduction,
            },
        },
    },
    pages: {
        signIn: "/login",
    },
    providers: [
        Credentials({
            name: "credentials",
            credentials: {
                email: { label: "Email", type: "email" },
                password: { label: "Password", type: "password" },
            },
            async authorize(credentials, request) {
                const email = String(credentials?.email ?? "").trim().toLowerCase()
                const password = String(credentials?.password ?? "")

                const ip =
                    request?.headers?.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown"
                const rateKey = `${ip}:${email}`

                if (!isE2eMode()) {
                    if (await loginLockout.isLockedAsync(rateKey)) {
                        throw new Error(
                            "Cuenta bloqueada temporalmente por intentos fallidos."
                        )
                    }

                    const { success } = await loginLimiter.limit(rateKey)
                    if (!success) {
                        throw new Error("Demasiados intentos. Intenta más tarde.")
                    }
                }

                if (!email || !password) {
                    throw new Error("Credenciales incorrectas")
                }

                const user = await prisma.user.findUnique({
                    where: { email },
                })

                const passwordMatch = await bcrypt.compare(
                    password,
                    user?.password ?? dummyPasswordHash
                )

                if (!user || !passwordMatch) {
                    if (!isE2eMode()) {
                        await loginLockout.recordFailureAsync(rateKey)
                    }
                    throw new Error("Credenciales incorrectas")
                }

                if (user.suspendedAt) {
                    await loginLockout.recordFailureAsync(rateKey)
                    throw new Error("Cuenta suspendida. Contacta a soporte.")
                }

                if (requireEmailVerification && !user.emailVerified) {
                    throw new EmailNotVerifiedError()
                }

                if (!isE2eMode()) {
                    await loginLockout.resetAsync(rateKey)
                }

                await prisma.user.update({
                    where: { id: user.id },
                    data: { lastLoginAt: new Date() },
                })

                return {
                    id: user.id,
                    email: user.email,
                    name: user.name,
                    role: user.role,
                }
            },
        }),
    ],
    callbacks: {
        async jwt({ token, user, trigger, session }) {
            if (trigger === "update") {
                const data = (session ?? {}) as {
                    impersonation?: { id?: string } | null
                    user?: { workspaceId?: string | null }
                }
                const requestedWorkspaceId = data.user?.workspaceId

                // La impersonación solo se toca si el payload la incluye; así un
                // cambio de workspace no la borra. La fila de base de datos es la
                // fuente de verdad: el cliente no puede elegir a quién impersonar,
                // solo pedir una fila propia.
                if ("impersonation" in data) {
                    const requested = data.impersonation
                    const row =
                        requested?.id
                            ? await prisma.adminImpersonation.findUnique({
                                  where: { id: requested.id },
                              })
                            : null

                    if (
                        row &&
                        row.actorId === token.id &&
                        !row.endedAt &&
                        row.expiresAt.getTime() > Date.now()
                    ) {
                        token.impersonation = {
                            id: row.id,
                            actorId: row.actorId,
                            actorEmail: row.actorEmail,
                            targetId: row.targetUserId,
                            targetEmail: row.targetEmail,
                            targetName: row.targetName,
                            reason: row.reason,
                            startedAt: row.startedAt.getTime(),
                            expiresAt: row.expiresAt.getTime(),
                        }
                    } else {
                        token.impersonation = null
                    }
                }

                // Cambio de workspace activo: se valida contra la membership
                // del usuario efectivo antes de guardarlo en el token. Durante
                // una impersonación el workspace lo decide el usuario objetivo
                // en cada petición, no el token.
                if (
                    typeof requestedWorkspaceId === "string" &&
                    requestedWorkspaceId &&
                    !activeImpersonation(token)
                ) {
                    const membership = await prisma.membership.findUnique({
                        where: {
                            workspaceId_userId: {
                                workspaceId: requestedWorkspaceId,
                                userId: token.id as string,
                            },
                        },
                        select: { workspaceId: true },
                    })

                    if (membership) {
                        token.workspaceId = membership.workspaceId
                    }
                }

                return token
            }

            if (user) {
                const dbUser = await prisma.user.findUnique({
                    where: { id: user.id },
                    select: {
                        tokenVersion: true,
                        role: true,
                        suspendedAt: true,
                        memberships: {
                            select: { workspaceId: true },
                            orderBy: [{ createdAt: "asc" }, { id: "asc" }],
                            take: 1,
                        },
                    },
                })
                if (dbUser?.suspendedAt) {
                    return null
                }
                token.id = user.id
                token.role = dbUser?.role ?? "USER"
                token.tokenVersion = dbUser?.tokenVersion ?? 0
                token.versionCheckedAt = Date.now()
                token.workspaceId = dbUser?.memberships[0]?.workspaceId ?? null
                return token
            }

            const lastCheck =
                typeof token.versionCheckedAt === "number" ? token.versionCheckedAt : 0
            if (Date.now() - lastCheck > TOKEN_VERSION_CHECK_MS) {
                const dbUser = await prisma.user.findUnique({
                    where: { id: token.id as string },
                    select: { tokenVersion: true, role: true, suspendedAt: true },
                })

                if (
                    !dbUser ||
                    dbUser.suspendedAt ||
                    dbUser.tokenVersion !== token.tokenVersion
                ) {
                    // Sesión revocada o cuenta suspendida: token nulo invalida la sesión.
                    return null
                }

                // Mantiene el rol al día sin consultar la base en cada request.
                token.role = dbUser.role
                token.versionCheckedAt = Date.now()
            }

            return token
        },
        async session({ session, token }) {
            if (!session.user) return session

            const impersonation = activeImpersonation(token)

            if (impersonation) {
                // Mientras dura la impersonación, la sesión opera como el
                // usuario objetivo, nunca como staff, y el workspace activo se
                // resuelve desde sus memberships (no del staff).
                session.user.id = impersonation.targetId
                session.user.email = impersonation.targetEmail
                session.user.name = impersonation.targetName
                session.user.role = "USER"
                session.user.workspaceId = null
                session.impersonation = impersonation
                return session
            }

            session.user.workspaceId =
                typeof token.workspaceId === "string" ? token.workspaceId : null
            session.user.id = token.id as string
            session.user.role = token.role === "STAFF" ? "STAFF" : "USER"
            session.impersonation = null
            return session
        },
    },
})