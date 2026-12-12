"use client"

import { useEffect, useRef, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import type { QuoteStatus } from "@prisma/client"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { EmptyState } from "@/components/ui/empty-state"
import { PaginationControls } from "@/components/ui/pagination-controls"
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table"
import { QuoteStatusBadge } from "@/components/cotizaciones/quote-status-badge"
import { QuoteForm } from "@/components/cotizaciones/quote-form"
import { QuoteDetailDialog } from "@/components/cotizaciones/quote-detail-dialog"
import { formatCurrency, formatDate } from "@/lib/utils"
import { PlusCircle, FileText, Search } from "lucide-react"
import type { PaginatedResult, QuoteDTO } from "@/types/crm"

export type QuoteStatusFilter = QuoteStatus | "TODAS"

const TABS: { label: string; value: QuoteStatusFilter }[] = [
    { label: "Todas", value: "TODAS" },
    { label: "Borrador", value: "BORRADOR" },
    { label: "Enviada", value: "ENVIADA" },
    { label: "Aceptada", value: "ACEPTADA" },
    { label: "Rechazada", value: "RECHAZADA" },
]

interface CotizacionesClientProps {
    initialData: PaginatedResult<QuoteDTO>
    initialStatus: QuoteStatusFilter
    initialSearch: string
    currentCursor: string | null
    dealOptions: { id: string; title: string }[]
}

function buildQuotesUrl(params: {
    status?: QuoteStatusFilter
    q?: string
    cursor?: string | null
}) {
    const sp = new URLSearchParams()
    if (params.status && params.status !== "TODAS") sp.set("status", params.status)
    if (params.q?.trim()) sp.set("q", params.q.trim())
    if (params.cursor) sp.set("cursor", params.cursor)
    const qs = sp.toString()
    return qs ? `/cotizaciones?${qs}` : "/cotizaciones"
}

export function CotizacionesClient({
    initialData,
    initialStatus,
    initialSearch,
    currentCursor,
    dealOptions,
}: CotizacionesClientProps) {
    const router = useRouter()
    const [isPending, startTransition] = useTransition()

    const [searchTerm, setSearchTerm] = useState(initialSearch)
    const [cursorHistory, setCursorHistory] = useState<string[]>([])
    const [formOpen, setFormOpen] = useState(false)
    const [selectedQuote, setSelectedQuote] = useState<QuoteDTO | null>(null)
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
                    buildQuotesUrl({
                        status: initialStatus,
                        q: searchTerm,
                    })
                )
            })
        }, 300)
        return () => clearTimeout(timer)
    }, [searchTerm, initialSearch, initialStatus, router])

    const handleTabChange = (nextStatus: QuoteStatusFilter) => {
        setCursorHistory([])
        startTransition(() => {
            router.push(
                buildQuotesUrl({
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
                buildQuotesUrl({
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
                router.push(buildQuotesUrl({ status: initialStatus, q: searchTerm }))
            })
            return
        }
        const nextHistory = [...cursorHistory]
        const prevCursor = nextHistory.pop() ?? ""
        setCursorHistory(nextHistory)
        startTransition(() => {
            router.push(
                buildQuotesUrl({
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
            router.push(buildQuotesUrl({ status: initialStatus, q: searchTerm }))
        })
    }

    const quotes = initialData.items
    const hasFilters = Boolean(initialSearch.trim()) || initialStatus !== "TODAS"

    return (
        <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                    <h1 className="text-3xl font-bold">Cotizaciones</h1>
                    <p className="text-muted-foreground mt-1">
                        Gestiona tus propuestas y cotizaciones de servicios
                    </p>
                </div>
                <Button onClick={() => setFormOpen(true)}>
                    <PlusCircle className="h-4 w-4 mr-2" />
                    Nueva Cotización
                </Button>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b pb-3">
                <div className="flex flex-wrap gap-1" role="tablist" aria-label="Filtrar cotizaciones por estado">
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
                    <label htmlFor="quotes-search" className="sr-only">
                        Buscar cotizaciones
                    </label>
                    <Search
                        aria-hidden="true"
                        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                    />
                    <Input
                        id="quotes-search"
                        placeholder="Buscar por número, deal o cliente..."
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        className="pl-9"
                    />
                </div>
            </div>

            {quotes.length === 0 ? (
                <EmptyState
                    icon={FileText}
                    title="Sin cotizaciones"
                    description={
                        hasFilters
                            ? "No hay cotizaciones que coincidan con el estado o búsqueda seleccionados."
                            : "Aún no has creado ninguna cotización."
                    }
                    action={
                        hasFilters ? (
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => {
                                    setSearchTerm("")
                                    setCursorHistory([])
                                    startTransition(() => router.push("/cotizaciones"))
                                }}
                            >
                                Limpiar filtros
                            </Button>
                        ) : (
                            <Button onClick={() => setFormOpen(true)}>
                                <PlusCircle className="h-4 w-4 mr-2" />
                                Crear primera cotización
                            </Button>
                        )
                    }
                />
            ) : (
                <div className={isPending ? "opacity-60 transition-opacity" : ""}>
                    <div className="rounded-lg border overflow-x-auto">
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Nro.</TableHead>
                                    <TableHead>Deal</TableHead>
                                    <TableHead>Cliente</TableHead>
                                    <TableHead className="text-right">Total</TableHead>
                                    <TableHead>Estado</TableHead>
                                    <TableHead>Válida hasta</TableHead>
                                    <TableHead className="text-right">Creada</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {quotes.map((quote) => {
                                    const clientName = quote.deal.client?.name ?? "—"
                                    return (
                                        <TableRow
                                            key={quote.id}
                                            className="cursor-pointer hover:bg-muted/50"
                                            onClick={() => {
                                                setSelectedQuote(quote)
                                                setDetailOpen(true)
                                            }}
                                        >
                                            <TableCell className="font-mono text-sm font-medium">
                                                {quote.quoteNumber}
                                            </TableCell>
                                            <TableCell className="font-medium">{quote.deal.title}</TableCell>
                                            <TableCell className="text-muted-foreground">{clientName}</TableCell>
                                            <TableCell className="text-right tabular-nums font-semibold">
                                                {formatCurrency(quote.total)}
                                            </TableCell>
                                            <TableCell>
                                                <QuoteStatusBadge status={quote.status} />
                                            </TableCell>
                                            <TableCell className="text-muted-foreground">
                                                {quote.validUntil ? formatDate(quote.validUntil) : "—"}
                                            </TableCell>
                                            <TableCell className="text-right text-muted-foreground text-sm">
                                                {formatDate(quote.createdAt)}
                                            </TableCell>
                                        </TableRow>
                                    )
                                })}
                            </TableBody>
                        </Table>
                    </div>

                    <PaginationControls
                        total={initialData.total}
                        itemCount={quotes.length}
                        hasNext={Boolean(initialData.nextCursor)}
                        hasPrev={cursorHistory.length > 0 || Boolean(currentCursor)}
                        onNext={handleNext}
                        onPrev={handlePrev}
                        onFirst={handleFirst}
                        loading={isPending}
                    />
                </div>
            )}

            <QuoteForm
                open={formOpen}
                onOpenChange={setFormOpen}
                deals={dealOptions}
                onSuccess={() => router.refresh()}
            />
            <QuoteDetailDialog
                quote={selectedQuote}
                open={detailOpen}
                onOpenChange={setDetailOpen}
                onStatusChange={() => router.refresh()}
                onDelete={() => router.refresh()}
            />
        </div>
    )
}
