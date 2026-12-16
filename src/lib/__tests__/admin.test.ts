import { describe, expect, it } from "vitest"
import { buildAdminUserWhere } from "@/lib/admin/search"
import { getSessionRole, isStaffRole } from "@/lib/admin/roles"
import { adminAuditActionLabel } from "@/lib/admin/audit-labels"
import {
    canImpersonateUser,
    canReactivateUser,
    canResendVerification,
    canRevokeSessions,
    canSuspendUser,
} from "@/lib/admin/policies"
import { adminActionSchema, impersonationSchema } from "@/lib/validations/admin"

describe("buildAdminUserWhere", () => {
    it("devuelve un filtro vacío sin búsqueda", () => {
        expect(buildAdminUserWhere()).toEqual({})
        expect(buildAdminUserWhere("")).toEqual({})
        expect(buildAdminUserWhere("   ")).toEqual({})
    })

    it("busca por email, nombre y RUT recortando espacios", () => {
        const where = buildAdminUserQuerySafe("  acme  ")
        const or = where.OR as Array<Record<string, unknown>>

        expect(or).toHaveLength(3)
        expect(or[0]).toEqual({ email: { contains: "acme", mode: "insensitive" } })
        expect(or[1]).toEqual({ name: { contains: "acme", mode: "insensitive" } })
        expect(or[2]).toEqual({
            clients: { some: { taxId: { contains: "acme", mode: "insensitive" } } },
        })
    })
})

function buildAdminUserQuerySafe(search: string) {
    const where = buildAdminUserWhere(search)
    if (!where.OR) throw new Error("Se esperaba un filtro OR")
    return where
}

describe("roles de administración", () => {
    it("reconoce únicamente STAFF como staff", () => {
        expect(isStaffRole("STAFF")).toBe(true)
        expect(isStaffRole("USER")).toBe(false)
        expect(isStaffRole(undefined)).toBe(false)
    })

    it("lee el rol de la sesión con fallback a USER", () => {
        expect(getSessionRole({ user: { role: "STAFF" } })).toBe("STAFF")
        expect(getSessionRole({ user: { role: "USER" } })).toBe("USER")
        expect(getSessionRole({ user: {} })).toBe("USER")
        expect(getSessionRole(null)).toBe("USER")
    })
})

describe("adminActionSchema", () => {
    it("acepta las acciones de soporte válidas", () => {
        expect(adminActionSchema.safeParse({ action: "REACTIVAR" }).success).toBe(true)
        expect(
            adminActionSchema.safeParse({ action: "SUSPENDER", reason: "Abuso" }).success
        ).toBe(true)
        expect(
            adminActionSchema.safeParse({ action: "AGREGAR_NOTA", body: "  Seguimiento  " })
        ).toMatchObject({ success: true })
        expect(
            adminActionSchema.safeParse({ action: "CAMBIAR_PLAN", plan: "PRO" }).success
        ).toBe(true)
    })

    it("rechaza acciones desconocidas y notas demasiado cortas", () => {
        expect(adminActionSchema.safeParse({ action: "BORRAR" }).success).toBe(false)
        expect(
            adminActionSchema.safeParse({ action: "AGREGAR_NOTA", body: "ok" }).success
        ).toBe(false)
        expect(
            adminActionSchema.safeParse({
                action: "SUSPENDER",
                reason: "x".repeat(501),
            }).success
        ).toBe(false)
        expect(
            adminActionSchema.safeParse({ action: "CAMBIAR_PLAN", plan: "ENTERPRISE" })
                .success
        ).toBe(false)
    })
})

describe("políticas de soporte", () => {
    const normalUser = {
        id: "user-1",
        role: "USER" as const,
        suspendedAt: null,
        emailVerified: null,
    }

    it("no permite suspender la propia cuenta ni a otro staff", () => {
        expect(canSuspendUser("user-1", normalUser).allowed).toBe(false)
        expect(
            canSuspendUser("staff-1", { ...normalUser, role: "STAFF" }).allowed
        ).toBe(false)
    })

    it("permite suspender una cuenta activa y bloquea repetirlo", () => {
        expect(canSuspendUser("staff-1", normalUser).allowed).toBe(true)
        expect(
            canSuspendUser("staff-1", { ...normalUser, suspendedAt: new Date() }).allowed
        ).toBe(false)
    })

    it("solo reactiva cuentas suspendidas", () => {
        expect(canReactivateUser(normalUser).allowed).toBe(false)
        expect(
            canReactivateUser({ ...normalUser, suspendedAt: new Date() }).allowed
        ).toBe(true)
    })

    it("no permite revocar la propia sesión", () => {
        expect(canRevokeSessions("staff-1", { id: "staff-1" }).allowed).toBe(false)
        expect(canRevokeSessions("staff-1", { id: "user-1" }).allowed).toBe(true)
    })

    it("solo reenvía la verificación a correos pendientes", () => {
        expect(canResendVerification(normalUser).allowed).toBe(true)
        expect(
            canResendVerification({ ...normalUser, emailVerified: new Date() }).allowed
        ).toBe(false)
    })
})

describe("impersonación", () => {
    const normalUser = {
        id: "user-1",
        role: "USER" as const,
        suspendedAt: null,
        emailVerified: new Date(),
    }

    it("exige un motivo de al menos 10 caracteres", () => {
        expect(impersonationSchema.safeParse({ reason: "corto" }).success).toBe(false)
        expect(
            impersonationSchema.safeParse({ reason: "  Revisar factura  " }).data
        ).toEqual({ reason: "Revisar factura" })
        expect(
            impersonationSchema.safeParse({ reason: "x".repeat(301) }).success
        ).toBe(false)
    })

    it("no permite impersonar la propia cuenta ni a otro staff", () => {
        expect(canImpersonateUser("user-1", normalUser).allowed).toBe(false)
        expect(
            canImpersonateUser("staff-1", { ...normalUser, role: "STAFF" }).allowed
        ).toBe(false)
    })

    it("no permite impersonar cuentas suspendidas", () => {
        expect(
            canImpersonateUser("staff-1", { ...normalUser, suspendedAt: new Date() })
                .allowed
        ).toBe(false)
    })

    it("permite impersonar a un usuario activo", () => {
        expect(canImpersonateUser("staff-1", normalUser)).toEqual({ allowed: true })
    })

    it("traduce las acciones de impersonación", () => {
        expect(adminAuditActionLabel("IMPERSONATION_STARTED")).toBe(
            "Inició una impersonación"
        )
        expect(adminAuditActionLabel("IMPERSONATION_ENDED")).toBe(
            "Finalizó la impersonación"
        )
        expect(adminAuditActionLabel("IMPERSONATION_EXPIRED")).toBe(
            "La impersonación expiró"
        )
    })
})

describe("adminAuditActionLabel", () => {
    it("traduce las acciones conocidas y conserva las desconocidas", () => {
        expect(adminAuditActionLabel("USER_VIEWED")).toBe("Consultó el usuario")
        expect(adminAuditActionLabel("USER_PROMOTED")).toBe("Promovió a staff")
        expect(adminAuditActionLabel("OTRA_ACCION")).toBe("OTRA_ACCION")
    })
})
