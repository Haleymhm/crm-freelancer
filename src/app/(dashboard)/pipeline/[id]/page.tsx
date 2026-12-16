import { notFound, redirect } from "next/navigation"
import { getTenantScope } from "@/lib/workspaces/context"
import { getDealDetail } from "@/lib/data/deals"
import { listClientOptions } from "@/lib/data/clients"
import { DealDetailClient } from "@/components/pipeline/deal-detail-client"

interface DealDetailPageProps {
    params: Promise<{ id: string }>
}

export default async function DealDetailPage({ params }: DealDetailPageProps) {
    const scope = await getTenantScope()
    if (!scope) {
        redirect("/login")
    }

    const { id } = await params
    const [deal, clients] = await Promise.all([
        getDealDetail(scope, id),
        listClientOptions(scope),
    ])

    if (!deal) {
        notFound()
    }

    return <DealDetailClient deal={deal} clients={clients} />
}
