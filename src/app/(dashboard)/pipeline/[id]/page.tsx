import { notFound, redirect } from "next/navigation"
import { auth } from "@/lib/auth"
import { getDealDetail } from "@/lib/data/deals"
import { listClientOptions } from "@/lib/data/clients"
import { DealDetailClient } from "@/components/pipeline/deal-detail-client"

interface DealDetailPageProps {
    params: Promise<{ id: string }>
}

export default async function DealDetailPage({ params }: DealDetailPageProps) {
    const session = await auth()
    if (!session?.user?.id) {
        redirect("/login")
    }

    const { id } = await params
    const [deal, clients] = await Promise.all([
        getDealDetail(session.user.id, id),
        listClientOptions(session.user.id),
    ])

    if (!deal) {
        notFound()
    }

    return <DealDetailClient deal={deal} clients={clients} />
}
