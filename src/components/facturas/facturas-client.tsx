"use client"

import { useEffect, useRef, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import type { InvoiceStatus } from "@prisma/client"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { EmptyState } from "@/components/ui/empty-state"
import { PaginationControls } from "@/components/ui/pagination-controls"
import { Plus, Receipt, Search } from "lucide-react"
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table"
import { InvoiceForm } from "@/components/facturas/invoice-form"
import { InvoiceDetailDialog } from "@/components/facturas/invoice-detail-dialog"
import { InvoiceStatusBadge } from "@/components/facturas/invoice-status-badge"
import { formatCurrency, formatDate } from "@/lib/utils"
import type { InvoiceDTO, PaginatedResult } from "@/types/crm"

export type InvoiceStatusFilter = InvoiceStatus | "TODAS"

const TABS: { label: string; value: InvoiceStatusFilter }[] = [
    { label: "Todas", value: "TODAS" },
    { label: "Pendiente", value: "PENDIENTE" },
    { label: "Pagada", value: "PAGADA" },
    { label: "Vencida", value: "VENCIDA" },
    { label: "Cancelada", value: "CANCELADA" },
]

interface FacturasClientProps {
    initialData: PaginatedResult<InvoiceDTO>
    initialStatus: InvoiceStatusFilter
    initialSearch: string
    currentCursor: string | null
    dealOptions: { id: string; title: string }[]
}

function buildInvoicesUrl(params: {
    status?: InvoiceStatusFilter
    q?: string
    cursor?: string | null
}) {
    const sp = new URLSearchParams()
    if (params.status && params.status !== "TODAS") sp.set("status", params.status)
    if (params.q?.trim()) sp.set("q", params.q.trim())
    if (params.cursor) sp.set("cursor", params.cursor)
    const qs = sp.toString()
    return qs ? `/facturas?${qs}` : "/facturas"
}

export function FacturasClient({
    initialData,
    initialStatus,
    initialSearch,
    currentCursor,
    dealOptions,
}: FacturasClientProps) {
    const router = useRouter()
    const [isPending, startTransition] = useTransition()

    const [searchTerm, setSearchTerm] = useState(initialSearch)
    const [cursorHistory, setCursorHistory] = useState<string[]>([])
    const [isFormOpen, setIsFormOpen] = useState(false)
    const [selectedInvoice, setSelectedInvoice] = useState<InvoiceDTO | null>(null)
    const [detailOpen, setDetailOpen] = useState(false)
    const isFirstMount = useRef(true)

    useEffect(() => {
        if (isFirstMount.current) {
            isFirstMount.current = false
            return
        }
        const timer = setTimeout(() => {
            if (searchTerm.trim() === initialSearch.trim()) return
            setCursorHistory([])
            startTransition(() => {
                router.push(
                    buildInvoicesUrl({
                        status: initialStatus,
                        q: searchTerm,
                    })
                )
            })
        }, 300)
        return () => clearTimeout(timer)
    }, [searchTerm, initialSearch, initialStatus, router])

    const handleTabChange = (nextStatus: InvoiceStatusFilter) => {
        setCursorHistory([])
        startTransition(() => {
            router.push(
                buildInvoicesUrl({
                    status: nextStatus,
                    q: searchTerm,
                })
            )
        })
    }

    const handleNext = () => {
        if (!initialData.nextCursor) return
        setCursorHistory((prev) => [...prev, currentCursor ?? ""])
        startTransition(() => {
            router.push(
                buildInvoicesUrl({
                    status: initialStatus,
                    q: searchTerm,
                    cursor: initialData.nextCursor,
                })
            )
        })
    }

    const handlePrev = () => {
        if (cursorHistory.length === 0) {
            if (!currentCursor) return
            startTransition(() => {
                router.push(buildInvoicesUrl({ status: initialStatus, q: searchTerm }))
            })
            return
        }
        const nextHistory = [...cursorHistory]
        const prevCursor = nextHistory.pop() ?? ""
        setCursorHistory(nextHistory)
        startTransition(() => {
            router.push(
                buildInvoicesUrl({
                    status: initialStatus,
                    q: searchTerm,
                    cursor: prevCursor || null,
                })
            )
        })
    }

    const handleFirst = () => {
        setCursorHistory([])
        startTransition(() => {
            router.push(buildInvoicesUrl({ status: initialStatus, q: searchTerm }))
        })
    }

    const invoices = initialData.items
    const hasFilters = Boolean(initialSearch.trim()) || initialStatus !== "TODAS"

    return (
        <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                    <h1 className="text-3xl font-bold">Facturas</h1>
                    <p className="text-muted-foreground mt-1">
                        Controla cobros, vencimientos y pagos de tus servicios
                    </p>
                </div>
                <Button onClick={() => setIsFormOpen(true)}>
                    <Plus className="mr-2 h-4 w-4" />
                    Nueva Factura
                </Button>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b pb-3">
                <div className="flex flex-wrap gap-1" role="tablist" aria-label="Filtrar facturas por estado">
                    {TABS.map((tab) => (
                        <button
                            key={tab.value}
                            type="button"
                            role="tab"
                            aria-selected={initialStatus === tab.value}
                            onClick={() => handleTabChange(tab.value)}
                            className={`px-3 py-1.5 text-sm font-medium rounded-md transition-colors ${
                                initialStatus === tab.value
                                    ? "bg-primary text-primary-foreground"
                                    : "text-muted-foreground hover:bg-accent hover:text-foreground"
                            }`}
                        >
                            {tab.label}
                        </button>
                    ))}
                </div>

                <div className="relative w-full sm:max-w-xs">
                    <label htmlFor="invoices-search" className="sr-only">
                        Buscar facturas
                    </label>
                    <Search
                        aria-hidden="true"
                        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                    />
                    <Input
                        id="invoices-search"
                        placeholder="Buscar por número, deal o cliente..."
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        className="pl-9"
                    />
                </div>
            </div>

            {invoices.length === 0 ? (
                <EmptyState
                    icon={Receipt}
                    title="No hay facturas registradas"
                    description={
                        hasFilters
                            ? "No encontramos facturas que coincidan con tu búsqueda o filtro."
                            : "Crea tu primera factura directamente o desde una cotización existente."
                    }
                    action={
                        hasFilters ? (
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => {
                                    setSearchTerm("")
                                    setCursorHistory([])
                                    startTransition(() => router.push("/facturas"))
                                }}
                            >
                                Limpiar filtros
                            </Button>
                        ) : (
                            <Button onClick={() => setIsFormOpen(true)}>
                                <Plus className="mr-2 h-4 w-4" />
                                Nueva Factura
                            </Button>
                        )
                    }
                />
            ) : (
                <div className={isPending ? "opacity-60 transition-opacity" : ""}>
                    <div className="rounded-md border overflow-x-auto">
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Nro. Factura</TableHead>
                                    <TableHead>Deal</TableHead>
                                    <TableHead>Cliente</TableHead>
                                    <TableHead className="text-right">Total</TableHead>
                                    <TableHead>Estado</TableHead>
                                    <TableHead>Vencimiento</TableHead>
                                    <TableHead className="text-right">Acciones</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {invoices.map((inv) => {
                                    const clientName = inv.deal.client?.name ?? "—"
                                    return (
                                        <TableRow key={inv.id}>
                                            <TableCell className="font-mono text-sm">
                                                {inv.invoiceNumber}
                                            </TableCell>
                                            <TableCell className="font-medium">{inv.deal.title}</TableCell>
                                            <TableCell>{clientName}</TableCell>
                                            <TableCell className="text-right font-semibold tabular-nums">
                                                {formatCurrency(inv.total)}
                                            </TableCell>
                                            <TableCell>
                                                <InvoiceStatusBadge status={inv.status} />
                                            </TableCell>
                                            <TableCell>{formatDate(inv.dueDate)}</TableCell>
                                            <TableCell className="text-right">
                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="sm"
                                                    onClick={() => {
                                                        setSelectedInvoice(inv)
                                                        setDetailOpen(true)
                                                    }}
                                                >
                                                    Ver detalle
                                                </Button>
                                            </TableCell>
                                        </TableRow>
                                    )
                                })}
                            </TableBody>
                        </Table>
                    </div>

                    <PaginationControls
                        total={initialData.total}
                        itemCount={invoices.length}
                        hasNext={Boolean(initialData.nextCursor)}
                        hasPrev={cursorHistory.length > 0 || Boolean(currentCursor)}
                        onNext={handleNext}
                        onPrev={handlePrev}
                        onFirst={handleFirst}
                        loading={isPending}
                    />
                </div>
            )}

            <InvoiceForm
                open={isFormOpen}
                onOpenChange={setIsFormOpen}
                deals={dealOptions}
                onSuccess={() => router.refresh()}
            />
            <InvoiceDetailDialog
                invoice={selectedInvoice}
                open={detailOpen}
                onOpenChange={setDetailOpen}
                onStatusChange={() => router.refresh()}
                onDelete={() => router.refresh()}
            />
        </div>
    )
}
