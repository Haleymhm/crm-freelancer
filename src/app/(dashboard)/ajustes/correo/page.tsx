import { redirect } from "next/navigation"
import { auth } from "@/lib/auth"
import { getWorkspaceActor } from "@/lib/workspaces/guards"
import { can } from "@/lib/workspaces/permissions"
import { getWorkspaceEmailConfigView } from "@/lib/email"
import { WorkspaceEmailClient } from "@/components/ajustes/workspace-email-client"

export const dynamic = "force-dynamic"

export default async function AjustesCorreoPage() {
    const session = await auth()
    if (!session?.user?.id) {
        redirect("/login")
    }

    const actor = await getWorkspaceActor()
    if (!actor || !session.user.email) {
        redirect("/")
    }

    if (!can(actor.role, "emailConfig.manage")) {
        redirect("/")
    }

    const view = await getWorkspaceEmailConfigView(actor.workspaceId)

    return (
        <WorkspaceEmailClient
            initialView={view}
            userEmail={session.user.email}
            readOnly={actor.impersonating}
        />
    )
}
