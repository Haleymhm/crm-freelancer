import { redirect } from "next/navigation"
import type { ClientType } from "@prisma/client"
import { getTenantScope } from "@/lib/workspaces/context"
import { listClients } from "@/lib/data/clients"
import { ClientesClient, type TypeFilter } from "@/components/clientes/clientes-client"

interface ClientesPageProps {
    searchParams: Promise<{
        q?: string
        type?: string
        cursor?: string
    }>
}

export default async function ClientesPage({ searchParams }: ClientesPageProps) {
    const scope = await getTenantScope()
    if (!scope) {
        redirect("/login")
    }

    const resolved = await searchParams
    const rawType = resolved.type
    const validType: ClientType | null =
        rawType === "PERSONA" || rawType === "EMPRESA" ? rawType : null
    const initialType: TypeFilter = validType ?? "ALL"
    const initialSearch = resolved.q ?? ""
    const currentCursor = resolved.cursor ?? null

    const initialData = await listClients({
        scope,
        search: initialSearch,
        type: validType,
        cursor: currentCursor,
        limit: 20,
    })

    return (
        <ClientesClient
            initialData={initialData}
            initialSearch={initialSearch}
            initialType={initialType}
            currentCursor={currentCursor}
        />
    )
}
