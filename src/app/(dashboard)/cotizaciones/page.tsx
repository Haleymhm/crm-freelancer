import { redirect } from "next/navigation"
import type { QuoteStatus } from "@prisma/client"
import { auth } from "@/lib/auth"
import { listQuotes } from "@/lib/data/quotes"
import { listDealOptions } from "@/lib/data/deals"
import {
    CotizacionesClient,
    type QuoteStatusFilter,
} from "@/components/cotizaciones/cotizaciones-client"

const VALID_STATUSES: QuoteStatus[] = ["BORRADOR", "ENVIADA", "ACEPTADA", "RECHAZADA"]

interface CotizacionesPageProps {
    searchParams: Promise<{
        status?: string
        q?: string
        cursor?: string
    }>
}

export default async function CotizacionesPage({ searchParams }: CotizacionesPageProps) {
    const session = await auth()
    if (!session?.user?.id) {
        redirect("/login")
    }

    const resolved = await searchParams
    const rawStatus = resolved.status
    const validStatus: QuoteStatus | null =
        rawStatus && VALID_STATUSES.includes(rawStatus as QuoteStatus)
            ? (rawStatus as QuoteStatus)
            : null
    const initialStatus: QuoteStatusFilter = validStatus ?? "TODAS"
    const initialSearch = resolved.q ?? ""
    const currentCursor = resolved.cursor ?? null

    const [initialData, dealOptions] = await Promise.all([
        listQuotes({
            userId: session.user.id,
            status: validStatus,
            search: initialSearch,
            cursor: currentCursor,
            limit: 20,
        }),
        listDealOptions(session.user.id),
    ])

    return (
        <CotizacionesClient
            initialData={initialData}
            initialStatus={initialStatus}
            initialSearch={initialSearch}
            currentCursor={currentCursor}
            dealOptions={dealOptions}
        />
    )
}
