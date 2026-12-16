import { notFound, redirect } from "next/navigation"
import { getTenantScope } from "@/lib/workspaces/context"
import { getClientDetail } from "@/lib/data/clients"
import { ClientDetailClient } from "@/components/clientes/client-detail-client"

interface ClientDetailPageProps {
    params: Promise<{ id: string }>
}

export default async function ClientDetailPage({ params }: ClientDetailPageProps) {
    const scope = await getTenantScope()
    if (!scope) {
        redirect("/login")
    }

    const { id } = await params
    const detail = await getClientDetail(scope, id)
    if (!detail) {
        notFound()
    }

    return <ClientDetailClient detail={detail} />
}
