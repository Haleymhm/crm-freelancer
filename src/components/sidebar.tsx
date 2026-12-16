"use client"

import { useEffect, useState, useTransition } from "react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { cn } from "@/lib/utils"
import {
    LayoutDashboard,
    Users,
    Package,
    Kanban,
    FileText,
    Receipt,
    BarChart3,
    Mail,
    LogOut,
    Menu,
    X,
    PanelLeftClose,
    PanelLeftOpen,
    ShieldCheck,
    UsersRound,
    CreditCard,
} from "lucide-react"
import { signOut } from "next-auth/react"
import { Button } from "@/components/ui/button"
import { UserBadge } from "@/components/user-badge"
import { switchWorkspaceAction } from "@/lib/workspaces/actions"

const menuItems = [
    { href: "/", label: "Dashboard", icon: LayoutDashboard },
    { href: "/clientes", label: "Clientes", icon: Users },
    { href: "/productos", label: "Productos", icon: Package },
    { href: "/pipeline", label: "Seguimiento", icon: Kanban },
    { href: "/cotizaciones", label: "Cotizaciones", icon: FileText },
    { href: "/facturas", label: "Facturas", icon: Receipt },
    { href: "/correos", label: "Correos", icon: Mail },
    { href: "/reportes", label: "Reportes", icon: BarChart3 },
    { href: "/precios", label: "Precios", icon: CreditCard },
    { href: "/equipo", label: "Equipo", icon: UsersRound },
]

function isRouteActive(pathname: string, href: string): boolean {
    if (href === "/") return pathname === "/"
    return pathname === href || pathname.startsWith(`${href}/`)
}

export interface WorkspaceOption {
    id: string
    name: string
}

interface SidebarProps {
    isStaff?: boolean
    userName?: string | null
    userEmail?: string | null
    role?: "USER" | "STAFF"
    workspaces?: WorkspaceOption[]
    activeWorkspaceId?: string | null
    workspaceLocked?: boolean
}

function WorkspaceSwitcher({
    workspaces,
    activeWorkspaceId,
    locked,
    compact = false,
}: {
    workspaces: WorkspaceOption[]
    activeWorkspaceId?: string | null
    locked: boolean
    compact?: boolean
}) {
    const router = useRouter()
    const current = activeWorkspaceId ?? workspaces[0]?.id ?? ""
    const [error, setError] = useState<string | null>(null)
    const [pending, startTransition] = useTransition()

    if (workspaces.length === 0) return null

    function handleChange(value: string) {
        setError(null)
        startTransition(async () => {
            const result = await switchWorkspaceAction(value)
            if (!result.ok) {
                setError(result.error ?? "No se pudo cambiar el workspace.")
                return
            }
            // El token se actualiza en el server action; este refresh vuelve a
            // pedir la página con la cookie nueva para reflejar los datos.
            router.refresh()
        })
    }

    const selectId = compact ? "workspace-mobile" : "workspace-desktop"

    return (
        <div className={cn(compact ? "space-y-1 px-4 pb-3" : "space-y-1 border-b px-3 py-2.5")}>
            <label
                htmlFor={selectId}
                className="block text-[11px] font-medium uppercase tracking-wide text-muted-foreground"
            >
                Workspace
            </label>
            <select
                id={selectId}
                aria-label="Workspace activo"
                value={current}
                onChange={(event) => handleChange(event.target.value)}
                disabled={locked || pending || workspaces.length < 2}
                title={locked ? "No disponible durante una impersonación" : undefined}
                className="w-full rounded-md border bg-background px-2 py-1.5 text-sm disabled:opacity-70"
            >
                {workspaces.map((workspace) => (
                    <option key={workspace.id} value={workspace.id}>
                        {workspace.name}
                    </option>
                ))}
            </select>
            {error ? (
                <p role="alert" className="text-xs text-destructive">
                    {error}
                </p>
            ) : null}
        </div>
    )
}

export function Sidebar({
    isStaff = false,
    userName,
    userEmail,
    role = "USER",
    workspaces = [],
    activeWorkspaceId = null,
    workspaceLocked = false,
}: SidebarProps) {
    const pathname = usePathname()
    const [collapsed, setCollapsed] = useState(false)
    const [mobileOpen, setMobileOpen] = useState(false)

    const items = isStaff
        ? [...menuItems, { href: "/admin", label: "Administración", icon: ShieldCheck }]
        : menuItems

    // Cerrar el drawer móvil al pulsar Escape o navegar por historial
    useEffect(() => {
        if (!mobileOpen) return
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === "Escape") setMobileOpen(false)
        }
        const onPopState = () => setMobileOpen(false)
        window.addEventListener("keydown", onKeyDown)
        window.addEventListener("popstate", onPopState)
        return () => {
            window.removeEventListener("keydown", onKeyDown)
            window.removeEventListener("popstate", onPopState)
        }
    }, [mobileOpen])

    return (
        <>
            {/* Barra superior móvil */}
            <header className="flex h-14 shrink-0 items-center justify-between border-b bg-card px-4 md:hidden">
                <div className="flex items-center gap-3">
                    <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label="Abrir menú de navegación"
                        aria-expanded={mobileOpen}
                        aria-controls="mobile-sidebar-drawer"
                        onClick={() => setMobileOpen(true)}
                    >
                        <Menu className="h-5 w-5" />
                    </Button>
                    <Link href="/" className="text-lg font-bold text-primary">
                        CRM Freelancer
                    </Link>
                </div>
                <UserBadge
                    name={userName}
                    email={userEmail}
                    role={role}
                    compact
                />
            </header>

            {/* Drawer móvil */}
            {mobileOpen && (
                <div className="fixed inset-0 z-50 flex md:hidden">
                    <div
                        aria-hidden="true"
                        className="fixed inset-0 bg-black/50 backdrop-blur-[1px]"
                        onClick={() => setMobileOpen(false)}
                    />
                    <aside
                        id="mobile-sidebar-drawer"
                        role="dialog"
                        aria-modal="true"
                        aria-label="Menú de navegación"
                        className="relative z-10 flex h-full w-64 flex-col border-r bg-card shadow-xl animate-in slide-in-from-left duration-200"
                    >
                        <div className="flex h-14 items-center justify-between border-b px-4">
                            <span className="text-lg font-bold text-primary">CRM Freelancer</span>
                            <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                aria-label="Cerrar menú de navegación"
                                onClick={() => setMobileOpen(false)}
                            >
                                <X className="h-5 w-5" />
                            </Button>
                        </div>
                        <div className="border-b">
                            <WorkspaceSwitcher
                                workspaces={workspaces}
                                activeWorkspaceId={activeWorkspaceId}
                                locked={workspaceLocked}
                                compact
                            />
                        </div>
                        <nav aria-label="Navegación principal" className="flex-1 space-y-1 p-3">
                            {items.map((item) => {
                                const Icon = item.icon
                                const isActive = isRouteActive(pathname, item.href)
                                return (
                                    <Link
                                        key={item.href}
                                        href={item.href}
                                        aria-current={isActive ? "page" : undefined}
                                        onClick={() => setMobileOpen(false)}
                                        className={cn(
                                            "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
                                            isActive
                                                ? "bg-primary text-primary-foreground"
                                                : "text-muted-foreground hover:bg-accent hover:text-accent-foreground"
                                        )}
                                    >
                                        <Icon aria-hidden="true" className="h-5 w-5 shrink-0" />
                                        <span>{item.label}</span>
                                    </Link>
                                )
                            })}
                        </nav>
                        <div className="border-t p-3">
                            <Button
                                type="button"
                                variant="ghost"
                                className="w-full justify-start gap-3"
                                onClick={() => signOut({ callbackUrl: "/login" })}
                            >
                                <LogOut aria-hidden="true" className="h-5 w-5 shrink-0" />
                                <span>Cerrar Sesión</span>
                            </Button>
                        </div>
                    </aside>
                </div>
            )}

            {/* Sidebar desktop colapsable */}
            <aside
                aria-label="Barra lateral"
                className={cn(
                    "hidden md:flex md:h-full md:shrink-0 md:flex-col border-r bg-card transition-[width] duration-200",
                    collapsed ? "md:w-16" : "md:w-56"
                )}
            >
                <div
                    className={cn(
                        "flex h-16 items-center border-b px-3",
                        collapsed ? "justify-center" : "justify-between px-4"
                    )}
                >
                    {!collapsed && (
                        <Link href="/" className="truncate text-lg font-bold text-primary">
                            CRM Freelancer
                        </Link>
                    )}
                    <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={collapsed ? "Expandir menú lateral" : "Colapsar menú lateral"}
                        aria-expanded={!collapsed}
                        title={collapsed ? "Expandir menú" : "Colapsar menú"}
                        onClick={() => setCollapsed((prev) => !prev)}
                    >
                        {collapsed ? (
                            <PanelLeftOpen className="h-4 w-4" />
                        ) : (
                            <PanelLeftClose className="h-4 w-4" />
                        )}
                    </Button>
                </div>

                {!collapsed ? (
                    <WorkspaceSwitcher
                        workspaces={workspaces}
                        activeWorkspaceId={activeWorkspaceId}
                        locked={workspaceLocked}
                    />
                ) : null}

                <nav aria-label="Navegación principal" className="flex-1 space-y-1 p-2.5">
                    {items.map((item) => {
                        const Icon = item.icon
                        const isActive = isRouteActive(pathname, item.href)
                        return (
                            <Link
                                key={item.href}
                                href={item.href}
                                aria-current={isActive ? "page" : undefined}
                                title={collapsed ? item.label : undefined}
                                aria-label={collapsed ? item.label : undefined}
                                className={cn(
                                    "flex items-center rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                                    collapsed ? "justify-center px-2" : "gap-3",
                                    isActive
                                        ? "bg-primary text-primary-foreground"
                                        : "text-muted-foreground hover:bg-accent hover:text-accent-foreground"
                                )}
                            >
                                <Icon aria-hidden="true" className="h-5 w-5 shrink-0" />
                                {!collapsed && <span className="truncate">{item.label}</span>}
                            </Link>
                        )
                    })}
                </nav>

                <div className="border-t p-2.5">
                    <Button
                        type="button"
                        variant="ghost"
                        title={collapsed ? "Cerrar Sesión" : undefined}
                        aria-label="Cerrar Sesión"
                        className={cn(
                            "w-full",
                            collapsed ? "justify-center px-2" : "justify-start gap-3"
                        )}
                        onClick={() => signOut({ callbackUrl: "/login" })}
                    >
                        <LogOut aria-hidden="true" className="h-5 w-5 shrink-0" />
                        {!collapsed && <span>Cerrar Sesión</span>}
                    </Button>
                </div>
            </aside>
        </>
    )
}
