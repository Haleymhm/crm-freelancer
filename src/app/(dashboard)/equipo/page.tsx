import { redirect } from "next/navigation"
import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { EquipoClient } from "@/components/equipo/equipo-client"
import { getWorkspaceActor } from "@/lib/workspaces/guards"
import { can, canInviteRole } from "@/lib/workspaces/permissions"
import {
    listTeamMembers,
    listWorkspaceAudit,
    listWorkspaceInvitations,
} from "@/lib/workspaces/team"

export const dynamic = "force-dynamic"

export default async function EquipoPage() {
    const session = await auth()
    if (!session?.user?.id) {
        redirect("/login")
    }

    const actor = await getWorkspaceActor()
    if (!actor) {
        redirect("/")
    }

    const canViewTeam = can(actor.role, "team.view")
    const canInvite = can(actor.role, "team.invite")

    const [workspace, members, invitations, audit] = await Promise.all([
        prisma.workspace.findUnique({
            where: { id: actor.workspaceId },
            select: { name: true },
        }),
        listTeamMembers(actor),
        canViewTeam ? listWorkspaceInvitations(actor) : Promise.resolve([]),
        canViewTeam ? listWorkspaceAudit(actor.workspaceId) : Promise.resolve([]),
    ])

    return (
        <EquipoClient
            workspaceName={workspace?.name ?? "Workspace"}
            actorRole={actor.role}
            canInvite={canInvite}
            canInviteAdmin={canInviteRole(actor.role, "ADMIN")}
            members={members}
            invitations={invitations}
            audit={audit}
        />
    )
}
