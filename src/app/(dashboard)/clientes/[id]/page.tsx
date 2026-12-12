import { notFound, redirect } from "next/navigation"
import { auth } from "@/lib/auth"
import { getClientDetail } from "@/lib/data/clients"
import { ClientDetailClient } from "@/components/clientes/client-detail-client"

interface ClientDetailPageProps {
    params: Promise<{ id: string }>
}

export default async function ClientDetailPage({ params }: ClientDetailPageProps) {
    const session = await auth()
    if (!session?.user?.id) {
        redirect("/login")
    }

    const { id } = await params
    const detail = await getClientDetail(session.user.id, id)
    if (!detail) {
        notFound()
    }

    return <ClientDetailClient detail={detail} />
}
