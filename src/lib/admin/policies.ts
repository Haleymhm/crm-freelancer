import type { UserRole } from "@prisma/client"

interface TargetUser {
    id: string
    role: UserRole
    suspendedAt: Date | string | null
    emailVerified: Date | string | null
}

export interface PolicyResult {
    allowed: boolean
    message?: string
}

const ALLOWED: PolicyResult = { allowed: true }

export function canSuspendUser(actorId: string, target: TargetUser): PolicyResult {
    if (target.id === actorId) {
        return { allowed: false, message: "No puedes suspender tu propia cuenta." }
    }
    if (target.role === "STAFF") {
        return {
            allowed: false,
            message: "No puedes suspender a otro miembro del staff. Revoca su rol primero.",
        }
    }
    if (target.suspendedAt) {
        return { allowed: false, message: "La cuenta ya está suspendida." }
    }
    return ALLOWED
}

export function canReactivateUser(target: TargetUser): PolicyResult {
    if (!target.suspendedAt) {
        return { allowed: false, message: "La cuenta no está suspendida." }
    }
    return ALLOWED
}

export function canRevokeSessions(actorId: string, target: Pick<TargetUser, "id">): PolicyResult {
    if (target.id === actorId) {
        return {
            allowed: false,
            message: "No puedes revocar tu propia sesión desde el backoffice.",
        }
    }
    return ALLOWED
}

export function canImpersonateUser(actorId: string, target: TargetUser): PolicyResult {
    if (target.id === actorId) {
        return { allowed: false, message: "No puedes impersonar tu propia cuenta." }
    }
    if (target.role === "STAFF") {
        return {
            allowed: false,
            message: "No puedes impersonar a otro miembro del staff.",
        }
    }
    if (target.suspendedAt) {
        return {
            allowed: false,
            message: "Reactiva la cuenta antes de impersonarla.",
        }
    }
    return ALLOWED
}

export function canResendVerification(target: TargetUser): PolicyResult {
    if (target.emailVerified) {
        return { allowed: false, message: "El correo ya está verificado." }
    }
    return ALLOWED
}
