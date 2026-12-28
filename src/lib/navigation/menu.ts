import type { UserRole } from "@prisma/client"

export type NavigationIcon =
    | "dashboard"
    | "clients"
    | "products"
    | "pipeline"
    | "quotes"
    | "invoices"
    | "emails"
    | "reports"
    | "pricing"
    | "team"
    | "emailSettings"
    | "admin"

export interface NavigationItem {
    href: string
    label: string
    icon: NavigationIcon
}

/** Menú del usuario cliente: todas las funciones del CRM. */
export const USER_MENU_ITEMS: readonly NavigationItem[] = [
    { href: "/", label: "Dashboard", icon: "dashboard" },
    { href: "/clientes", label: "Clientes", icon: "clients" },
    { href: "/productos", label: "Productos", icon: "products" },
    { href: "/pipeline", label: "Seguimiento", icon: "pipeline" },
    { href: "/cotizaciones", label: "Cotizaciones", icon: "quotes" },
    { href: "/facturas", label: "Facturas", icon: "invoices" },
    { href: "/correos", label: "Correos", icon: "emails" },
    { href: "/reportes", label: "Reportes", icon: "reports" },
    { href: "/precios", label: "Precios", icon: "pricing" },
    { href: "/equipo", label: "Equipo", icon: "team" },
]

/** Ajuste de correo propio del workspace, visible solo para OWNER/ADMIN. */
export const WORKSPACE_EMAIL_MENU_ITEM: NavigationItem = {
    href: "/ajustes/correo",
    label: "Correo del workspace",
    icon: "emailSettings",
}

/** Menú del personal de soporte: solo funciones del rol STAFF. */
export const STAFF_MENU_ITEMS: readonly NavigationItem[] = [
    { href: "/admin", label: "Administración", icon: "admin" },
]

export function getMenuItemsForRole(
    role: UserRole | string | null | undefined,
    workspaceRole?: "OWNER" | "ADMIN" | "MEMBER" | string | null
): NavigationItem[] {
    if (role === "STAFF") return [...STAFF_MENU_ITEMS]
    const items = [...USER_MENU_ITEMS]
    if (workspaceRole === "OWNER" || workspaceRole === "ADMIN") {
        items.push(WORKSPACE_EMAIL_MENU_ITEM)
    }
    return items
}

/** Únicas páginas del CRM a las que puede entrar una sesión STAFF. */
export function isAdminPagePath(pathname: string): boolean {
    return pathname === "/admin" || pathname.startsWith("/admin/")
}

/** APIs técnicas permitidas a STAFF; el resto del CRM responde 403. */
export function canStaffCallApi(pathname: string): boolean {
    return (
        pathname === "/api/auth" ||
        pathname.startsWith("/api/auth/") ||
        pathname === "/api/admin" ||
        pathname.startsWith("/api/admin/") ||
        pathname === "/api/health" ||
        pathname === "/api/registro"
    )
}
