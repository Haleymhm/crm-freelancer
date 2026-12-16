import { redirect } from "next/navigation"
import { auth } from "@/lib/auth"
import { resolveTenantScope } from "@/lib/workspaces/context"
import { listClients } from "@/lib/data/clients"
import { listDealOptions } from "@/lib/data/deals"
import { listInteractions } from "@/lib/data/interactions"
import { canSendFromAccount, isEmailConfigured } from "@/lib/email"
import { CorreosClient } from "@/components/correos/correos-client"

interface CorreosPageProps {
    searchParams: Promise<{ cliente?: string }>
}

export default async function CorreosPage({ searchParams }: CorreosPageProps) {
    const session = await auth()
    const scope = await resolveTenantScope(session)
    if (!session?.user?.id || !scope) {
        redirect("/login")
    }

    const resolved = await searchParams

    const [clientsResult, dealOptions, emails] = await Promise.all([
        listClients({ scope, limit: 100 }),
        listDealOptions(scope),
        listInteractions({ scope, type: "EMAIL", limit: 20 }),
    ])

    const emailConfigured = isEmailConfigured()
    const canSend = emailConfigured && canSendFromAccount(session.user.email)

    return (
        <CorreosClient
            clients={clientsResult.items.map((client) => ({
                id: client.id,
                name: client.name,
                email: client.email,
            }))}
            deals={dealOptions}
            emails={emails.items}
            initialClientId={resolved.cliente ?? null}
            emailConfigured={emailConfigured}
            canSend={canSend}
        />
    )
}
