import { redirect } from "next/navigation"
import { getTenantScope } from "@/lib/workspaces/context"
import { listDeals } from "@/lib/data/deals"
import { listClientOptions } from "@/lib/data/clients"
import { PipelineBoard } from "@/components/pipeline/pipeline-board"

interface PipelinePageProps {
    searchParams: Promise<{
        q?: string
    }>
}

export default async function PipelinePage({ searchParams }: PipelinePageProps) {
    const scope = await getTenantScope()
    if (!scope) {
        redirect("/login")
    }

    const resolved = await searchParams
    const initialSearch = resolved.q ?? ""

    const [initialData, clients] = await Promise.all([
        listDeals({
            scope,
            search: initialSearch,
            limit: 150,
        }),
        listClientOptions(scope),
    ])

    return (
        <PipelineBoard
            initialData={initialData}
            clients={clients}
            initialSearch={initialSearch}
        />
    )
}
