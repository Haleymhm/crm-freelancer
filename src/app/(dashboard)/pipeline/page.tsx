import { redirect } from "next/navigation"
import { auth } from "@/lib/auth"
import { listDeals } from "@/lib/data/deals"
import { listClientOptions } from "@/lib/data/clients"
import { PipelineBoard } from "@/components/pipeline/pipeline-board"

interface PipelinePageProps {
    searchParams: Promise<{
        q?: string
    }>
}

export default async function PipelinePage({ searchParams }: PipelinePageProps) {
    const session = await auth()
    if (!session?.user?.id) {
        redirect("/login")
    }

    const resolved = await searchParams
    const initialSearch = resolved.q ?? ""

    const [initialData, clients] = await Promise.all([
        listDeals({
            userId: session.user.id,
            search: initialSearch,
            limit: 150,
        }),
        listClientOptions(session.user.id),
    ])

    return (
        <PipelineBoard
            initialData={initialData}
            clients={clients}
            initialSearch={initialSearch}
        />
    )
}
