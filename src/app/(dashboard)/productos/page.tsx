import { redirect } from "next/navigation"
import { getTenantScope } from "@/lib/workspaces/context"
import { listProducts } from "@/lib/data/products"
import {
    ProductosClient,
    type ProductStatusFilter,
} from "@/components/productos/productos-client"

interface ProductosPageProps {
    searchParams: Promise<{
        q?: string
        status?: string
        cursor?: string
    }>
}

export default async function ProductosPage({ searchParams }: ProductosPageProps) {
    const scope = await getTenantScope()
    if (!scope) {
        redirect("/login")
    }

    const resolved = await searchParams
    const initialSearch = resolved.q ?? ""
    const currentCursor = resolved.cursor ?? null
    const initialStatus: ProductStatusFilter =
        resolved.status === "ALL" || resolved.status === "ARCHIVED"
            ? resolved.status
            : "ACTIVE"

    const initialData = await listProducts({
        scope,
        search: initialSearch,
        status: initialStatus,
        cursor: currentCursor,
        limit: 20,
    })

    return (
        <ProductosClient
            initialData={initialData}
            initialSearch={initialSearch}
            initialStatus={initialStatus}
            currentCursor={currentCursor}
        />
    )
}
