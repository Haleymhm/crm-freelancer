import { describe, expect, it } from "vitest"
import {
    STAFF_MENU_ITEMS,
    USER_MENU_ITEMS,
    WORKSPACE_EMAIL_MENU_ITEM,
    canStaffCallApi,
    getMenuItemsForRole,
    isAdminPagePath,
} from "@/lib/navigation/menu"

describe("navegación por rol", () => {
    it("el menú USER incluye todas las funciones del CRM y no Administración", () => {
        const items = getMenuItemsForRole("USER")
        expect(items).toEqual([...USER_MENU_ITEMS])
        expect(items.map((item) => item.href)).toEqual([
            "/",
            "/clientes",
            "/productos",
            "/pipeline",
            "/cotizaciones",
            "/facturas",
            "/correos",
            "/reportes",
            "/precios",
            "/equipo",
        ])
        expect(items.some((item) => item.href === "/admin")).toBe(false)
    })

    it("solo OWNER y ADMIN ven el acceso a la configuración de correo del workspace", () => {
        const ownerItems = getMenuItemsForRole("USER", "OWNER")
        const adminItems = getMenuItemsForRole("USER", "ADMIN")
        expect(ownerItems).toContainEqual(WORKSPACE_EMAIL_MENU_ITEM)
        expect(adminItems).toContainEqual(WORKSPACE_EMAIL_MENU_ITEM)
        expect(WORKSPACE_EMAIL_MENU_ITEM.href).toBe("/ajustes/correo")

        expect(getMenuItemsForRole("USER", "MEMBER")).toEqual([...USER_MENU_ITEMS])
        expect(getMenuItemsForRole("USER", null)).toEqual([...USER_MENU_ITEMS])
        expect(getMenuItemsForRole("STAFF", "OWNER")).toEqual([...STAFF_MENU_ITEMS])
    })

    it("el menú STAFF contiene solo Administración", () => {
        expect(getMenuItemsForRole("STAFF")).toEqual([
            { href: "/admin", label: "Administración", icon: "admin" },
        ])
        expect(STAFF_MENU_ITEMS).toHaveLength(1)
    })

    it("cualquier rol desconocido o ausente recibe el menú USER", () => {
        expect(getMenuItemsForRole("USER")).toEqual([...USER_MENU_ITEMS])
        expect(getMenuItemsForRole(null)).toEqual([...USER_MENU_ITEMS])
        expect(getMenuItemsForRole(undefined)).toEqual([...USER_MENU_ITEMS])
        expect(getMenuItemsForRole("OWNER")).toEqual([...USER_MENU_ITEMS])
    })

    it("el staff solo puede abrir páginas /admin y APIs permitidas", () => {
        expect(isAdminPagePath("/admin")).toBe(true)
        expect(isAdminPagePath("/admin/usuarios/u1")).toBe(true)
        expect(isAdminPagePath("/")).toBe(false)
        expect(isAdminPagePath("/clientes")).toBe(false)
        expect(isAdminPagePath("/administracion")).toBe(false)

        expect(canStaffCallApi("/api/auth/session")).toBe(true)
        expect(canStaffCallApi("/api/admin/usuarios/u1/acciones")).toBe(true)
        expect(canStaffCallApi("/api/health")).toBe(true)
        expect(canStaffCallApi("/api/registro")).toBe(true)
        expect(canStaffCallApi("/api/clientes")).toBe(false)
        expect(canStaffCallApi("/api/equipo/invitaciones")).toBe(false)
        expect(canStaffCallApi("/api/facturas/f1/enviar")).toBe(false)
    })
})
