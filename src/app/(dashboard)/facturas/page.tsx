import { redirect } from "next/navigation"
import type { InvoiceStatus } from "@prisma/client"
import { auth } from "@/lib/auth"
import { listInvoices } from "@/lib/data/invoices"
import { listDealOptions } from "@/lib/data/deals"
import {
    FacturasClient,
    type InvoiceStatusFilter,
} from "@/components/facturas/facturas-client"

const VALID_STATUSES: InvoiceStatus[] = ["PENDIENTE", "PAGADA", "VENCIDA", "CANCELADA"]

interface FacturasPageProps {
    searchParams: Promise<{
        status?: string
        q?: string
        cursor?: string
    }>
}

export default async function FacturasPage({ searchParams }: FacturasPageProps) {
    const session = await auth()
    if (!session?.user?.id) {
        redirect("/login")
    }

    const resolved = await searchParams
    const rawStatus = resolved.status
    const validStatus: InvoiceStatus | null =
        rawStatus && VALID_STATUSES.includes(rawStatus as InvoiceStatus)
            ? (rawStatus as InvoiceStatus)
            : null
    const initialStatus: InvoiceStatusFilter = validStatus ?? "TODAS"
    const initialSearch = resolved.q ?? ""
    const currentCursor = resolved.cursor ?? null

    const [initialData, dealOptions] = await Promise.all([
        listInvoices({
            userId: session.user.id,
            status: validStatus,
            search: initialSearch,
            cursor: currentCursor,
            limit: 20,
        }),
        listDealOptions(session.user.id),
    ])

    return (
        <FacturasClient
            initialData={initialData}
            initialStatus={initialStatus}
            initialSearch={initialSearch}
            currentCursor={currentCursor}
            dealOptions={dealOptions}
        />
    )
}
