import { ImpersonationBanner } from "@/components/admin/impersonation-banner"
import { Sidebar } from "@/components/sidebar"
import { UserBadge } from "@/components/user-badge"
import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { getSessionRole } from "@/lib/admin/roles"
import { resolveTenantScope } from "@/lib/workspaces/context"
import { listUserWorkspaces } from "@/lib/workspaces/service"
import { redirect } from "next/navigation"

export default async function DashboardLayout({
    children,
}: {
    children: React.ReactNode
}) {
    const session = await auth()

    if (!session?.user?.id) {
        redirect("/login")
    }

    // La suspensión debe cortar el acceso en la siguiente navegación, sin
    // esperar a que el JWT se revalide.
    const currentUser = await prisma.user.findUnique({
        where: { id: session.user.id },
        select: { suspendedAt: true },
    })

    if (!currentUser || currentUser.suspendedAt) {
        redirect("/login?suspendida=1")
    }

    const scope = await resolveTenantScope(session)

    if (!scope) {
        redirect("/login")
    }

    const memberships = await listUserWorkspaces(session.user.id)
    const workspaces = memberships.map((membership) => ({
        id: membership.workspace.id,
        name: membership.workspace.name,
    }))
    const workspaceRole =
        memberships.find((membership) => membership.workspace.id === scope.workspaceId)
            ?.role ?? null

    const role = getSessionRole(session)

    return (
        <div className="flex min-h-screen flex-col bg-background md:h-screen">
            {session.impersonation ? (
                <ImpersonationBanner impersonation={session.impersonation} />
            ) : null}
            <div className="flex min-h-0 flex-1 flex-col md:flex-row">
                <Sidebar
                    userName={session.user.name}
                    userEmail={session.user.email}
                    role={role}
                    workspaces={workspaces}
                    activeWorkspaceId={scope.workspaceId}
                    workspaceLocked={Boolean(session.impersonation)}
                    workspaceRole={workspaceRole}
                />
                <div className="flex min-w-0 flex-1 flex-col md:min-h-0">
                    <header className="sticky top-0 z-30 hidden h-14 shrink-0 items-center justify-end border-b bg-card px-6 md:flex">
                        <UserBadge
                            name={session.user.name}
                            email={session.user.email}
                            role={role}
                        />
                    </header>
                    <main className="flex-1 overflow-y-auto">
                        <div className="container mx-auto p-4 sm:p-6">
                            {children}
                        </div>
                    </main>
                </div>
            </div>
        </div>
    )
}
