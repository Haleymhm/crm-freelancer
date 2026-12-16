import type { UserRole } from "@prisma/client"

type SessionLike = { user?: { role?: unknown } | null } | null

/** Indica si un rol corresponde al personal con acceso al backoffice. */
export function isStaffRole(role: unknown): role is "STAFF" {
    return role === "STAFF"
}

/** Lee el rol de la sesión y cae a USER ante cualquier valor inesperado. */
export function getSessionRole(session: SessionLike): UserRole {
    return isStaffRole(session?.user?.role) ? "STAFF" : "USER"
}
