import { describe, expect, it } from "vitest"
import { buildAdminUserWhere } from "@/lib/admin/search"
import { getSessionRole, isStaffRole } from "@/lib/admin/roles"
import { adminAuditActionLabel } from "@/lib/admin/audit-labels"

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

describe("adminAuditActionLabel", () => {
    it("traduce las acciones conocidas y conserva las desconocidas", () => {
        expect(adminAuditActionLabel("USER_VIEWED")).toBe("Consultó el usuario")
        expect(adminAuditActionLabel("USER_PROMOTED")).toBe("Promovió a staff")
        expect(adminAuditActionLabel("OTRA_ACCION")).toBe("OTRA_ACCION")
    })
})
