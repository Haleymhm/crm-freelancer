import { redirect } from "next/navigation"
import { auth } from "@/lib/auth"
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
    const session = await auth()
    if (!session?.user?.id) {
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
        userId: session.user.id,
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
