"use client"

import { useEffect, useRef, useState, useTransition } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
    DndContext,
    DragOverlay,
    KeyboardSensor,
    PointerSensor,
    TouchSensor,
    closestCorners,
    useDraggable,
    useDroppable,
    useSensor,
    useSensors,
    type DragEndEvent,
    type DragStartEvent,
} from "@dnd-kit/core"
import { CSS } from "@dnd-kit/utilities"
import type { DealStage } from "@prisma/client"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { useToast } from "@/components/ui/toast"
import { DealFormDialog } from "@/components/pipeline/deal-form-dialog"
import { DealDeleteDialog, type DealToDelete } from "@/components/pipeline/deal-delete-dialog"
import { QuoteDetailDialog } from "@/components/cotizaciones/quote-detail-dialog"
import { DEAL_STAGES, DEAL_STAGE_MAP, type StageConfig } from "@/lib/stages"
import { formatCurrency, cn } from "@/lib/utils"
import {
    Plus,
    Trash2,
    Edit2,
    FileText,
    Search,
    UserRound,
    MoreVertical,
    ArrowRight,
    Eye,
    Bell,
    MessageSquare,
} from "lucide-react"
import type {
    ClientOptionDTO,
    DealDTO,
    PaginatedResult,
    QuoteDTO,
} from "@/types/crm"

interface PipelineBoardProps {
    initialData: PaginatedResult<DealDTO>
    clients: ClientOptionDTO[]
    initialSearch: string
}

interface DealCardProps {
    deal: DealDTO
    isDraggingOverlay?: boolean
    onOpenQuote: (deal: DealDTO) => void
    onEdit: (deal: DealDTO) => void
    onDelete: (deal: DealDTO) => void
    onMoveStage: (dealId: string, stage: DealStage) => void
}

function DealCardContent({
    deal,
    isDraggingOverlay = false,
    onOpenQuote,
    onEdit,
    onDelete,
    onMoveStage,
}: DealCardProps) {
    const latestQuote = deal.quotes[0]
    const interactionsCount = deal._count.interactions ?? 0
    const remindersCount = deal._count.reminders ?? 0

    return (
        <Card
            className={cn(
                "group rounded-lg border-slate-200/90 bg-white p-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-[border-color,box-shadow] duration-200 hover:border-blue-200 hover:shadow-[0_8px_20px_rgba(15,23,42,0.08)]",
                isDraggingOverlay && "rotate-1 shadow-xl ring-2 ring-blue-500/30"
            )}
        >
            <div className="flex min-w-0 items-start justify-between gap-2">
                <Link
                    href={`/pipeline/${deal.id}`}
                    className="line-clamp-2 min-w-0 text-[13px] font-semibold leading-[1.35] text-slate-800 hover:text-blue-600 hover:underline"
                >
                    {deal.title}
                </Link>

                <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                        <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label={`Opciones de ${deal.title}`}
                            className="h-6 w-6 shrink-0 text-slate-400 hover:text-slate-700"
                        >
                            <MoreVertical className="h-3.5 w-3.5" />
                        </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-52">
                        <DropdownMenuItem asChild>
                            <Link href={`/pipeline/${deal.id}`}>
                                <Eye className="mr-2 h-4 w-4" />
                                Ver detalle
                            </Link>
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => onEdit(deal)}>
                            <Edit2 className="mr-2 h-4 w-4" />
                            Editar oportunidad
                        </DropdownMenuItem>
                        {latestQuote && (
                            <DropdownMenuItem onClick={() => onOpenQuote(deal)}>
                                <FileText className="mr-2 h-4 w-4" />
                                Ver cotización ({latestQuote.quoteNumber})
                            </DropdownMenuItem>
                        )}
                        <DropdownMenuSeparator />
                        <DropdownMenuLabel className="text-[11px] font-medium text-muted-foreground">
                            Mover a etapa
                        </DropdownMenuLabel>
                        {DEAL_STAGES.filter((s) => s.value !== deal.stage).map((stage) => (
                            <DropdownMenuItem
                                key={stage.value}
                                onClick={() => onMoveStage(deal.id, stage.value)}
                            >
                                <ArrowRight className="mr-2 h-3.5 w-3.5 text-muted-foreground" />
                                {stage.label}
                            </DropdownMenuItem>
                        ))}
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                            className="text-red-600 focus:text-red-600"
                            onClick={() => onDelete(deal)}
                        >
                            <Trash2 className="mr-2 h-4 w-4" />
                            Eliminar
                        </DropdownMenuItem>
                    </DropdownMenuContent>
                </DropdownMenu>
            </div>

            <p className="mt-2.5 text-[13px] font-semibold tabular-nums text-slate-700">
                {formatCurrency(deal.value)}
            </p>

            {deal.client && (
                <p className="mt-1.5 flex min-w-0 items-center gap-1.5 text-[11px] text-slate-500">
                    <UserRound
                        aria-hidden="true"
                        className="h-3.5 w-3.5 shrink-0 text-slate-400"
                    />
                    <Link
                        href={`/clientes/${deal.client.id}`}
                        className="truncate hover:text-slate-800 hover:underline"
                    >
                        {deal.client.name}
                    </Link>
                </p>
            )}

            <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-2">
                <div className="flex items-center gap-2 text-[11px] text-slate-400">
                    {interactionsCount > 0 && (
                        <span
                            title={`${interactionsCount} interacciones`}
                            className="inline-flex items-center gap-1"
                        >
                            <MessageSquare aria-hidden="true" className="h-3 w-3" />
                            {interactionsCount}
                        </span>
                    )}
                    {remindersCount > 0 && (
                        <span
                            title={`${remindersCount} recordatorios`}
                            className="inline-flex items-center gap-1"
                        >
                            <Bell aria-hidden="true" className="h-3 w-3" />
                            {remindersCount}
                        </span>
                    )}
                </div>

                <div className="flex items-center gap-1">
                    {latestQuote && (
                        <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label={`Ver cotización de ${deal.title}`}
                            title={`Ver ${latestQuote.quoteNumber}`}
                            className="h-7 w-7 rounded-md text-slate-400 hover:bg-blue-50 hover:text-blue-600"
                            onClick={() => onOpenQuote(deal)}
                        >
                            <FileText className="h-3.5 w-3.5" />
                        </Button>
                    )}
                    <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`Editar ${deal.title}`}
                        title="Editar oportunidad"
                        className="h-7 w-7 rounded-md text-slate-400 hover:bg-blue-50 hover:text-blue-600"
                        onClick={() => onEdit(deal)}
                    >
                        <Edit2 className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`Eliminar ${deal.title}`}
                        title="Eliminar oportunidad"
                        className="h-7 w-7 rounded-md text-slate-400 hover:bg-red-50 hover:text-red-600"
                        onClick={() => onDelete(deal)}
                    >
                        <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                </div>
            </div>
        </Card>
    )
}

function DraggableDealCard(props: DealCardProps) {
    const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
        id: props.deal.id,
        data: { deal: props.deal },
    })

    const style = transform
        ? {
              transform: CSS.Translate.toString(transform),
          }
        : undefined

    return (
        <div
            ref={setNodeRef}
            style={style}
            {...listeners}
            {...attributes}
            className={cn(
                "cursor-grab touch-manipulation active:cursor-grabbing",
                isDragging && "opacity-35"
            )}
        >
            <DealCardContent {...props} />
        </div>
    )
}

interface DroppableStageColumnProps {
    stage: StageConfig
    deals: DealDTO[]
    onOpenQuote: (deal: DealDTO) => void
    onEdit: (deal: DealDTO) => void
    onDelete: (deal: DealDTO) => void
    onMoveStage: (dealId: string, stage: DealStage) => void
}

function DroppableStageColumn({
    stage,
    deals,
    onOpenQuote,
    onEdit,
    onDelete,
    onMoveStage,
}: DroppableStageColumnProps) {
    const { setNodeRef, isOver } = useDroppable({
        id: stage.value,
    })

    const total = deals.reduce((sum, d) => sum + d.value, 0)
    const stageTitleId = `pipeline-stage-${stage.value.toLowerCase()}`

    return (
        <section
            ref={setNodeRef}
            aria-labelledby={stageTitleId}
            className={cn(
                "flex h-full min-h-[420px] snap-start flex-col overflow-hidden rounded-xl bg-slate-100/90 p-2.5 transition-colors",
                isOver && "bg-blue-50/90 ring-2 ring-blue-400/50"
            )}
        >
            <header className="flex items-center gap-2 px-1 py-1.5">
                <span
                    aria-hidden="true"
                    className={`h-2 w-2 shrink-0 rounded-full ${stage.color}`}
                />
                <h2
                    id={stageTitleId}
                    className="truncate text-xs font-semibold text-slate-700"
                >
                    {stage.label}
                </h2>
                <span
                    title={`Total de la etapa: ${formatCurrency(total)}`}
                    className="rounded-full bg-slate-200/80 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-slate-500"
                >
                    {deals.length}
                </span>
            </header>

            <div className="mt-1 flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-0.5 pb-1">
                {deals.map((deal) => (
                    <DraggableDealCard
                        key={deal.id}
                        deal={deal}
                        onOpenQuote={onOpenQuote}
                        onEdit={onEdit}
                        onDelete={onDelete}
                        onMoveStage={onMoveStage}
                    />
                ))}

                {deals.length === 0 && (
                    <div className="flex min-h-[88px] flex-1 items-center justify-center rounded-lg border border-dashed border-slate-200 bg-white/40 px-4 text-center">
                        <p className="text-[11px] leading-4 text-slate-400">
                            Suelta una oportunidad aquí
                        </p>
                    </div>
                )}
            </div>
        </section>
    )
}

export function PipelineBoard({
    initialData,
    clients,
    initialSearch,
}: PipelineBoardProps) {
    const router = useRouter()
    const { toast } = useToast()
    const [isPending, startTransition] = useTransition()

    const [optimisticStages, setOptimisticStages] = useState<Record<string, DealStage>>({})
    const deals = initialData.items.map((deal) =>
        optimisticStages[deal.id]
            ? { ...deal, stage: optimisticStages[deal.id] }
            : deal
    )
    const [activeDeal, setActiveDeal] = useState<DealDTO | null>(null)
    const [searchTerm, setSearchTerm] = useState(initialSearch)
    const [isFormOpen, setIsFormOpen] = useState(false)
    const [editingDeal, setEditingDeal] = useState<DealDTO | null>(null)
    const [dealToDelete, setDealToDelete] = useState<DealToDelete | null>(null)
    const [deleteOpen, setDeleteOpen] = useState(false)
    const [selectedQuote, setSelectedQuote] = useState<QuoteDTO | null>(null)
    const [quoteDetailOpen, setQuoteDetailOpen] = useState(false)
    const isFirstMount = useRef(true)

    useEffect(() => {
        if (isFirstMount.current) {
            isFirstMount.current = false
            return
        }
        const timer = setTimeout(() => {
            if (searchTerm.trim() === initialSearch.trim()) return
            const sp = new URLSearchParams()
            if (searchTerm.trim()) sp.set("q", searchTerm.trim())
            const qs = sp.toString()
            startTransition(() => {
                router.push(qs ? `/pipeline?${qs}` : "/pipeline")
            })
        }, 300)
        return () => clearTimeout(timer)
    }, [searchTerm, initialSearch, router])

    const sensors = useSensors(
        useSensor(PointerSensor, {
            activationConstraint: { distance: 6 },
        }),
        useSensor(TouchSensor, {
            activationConstraint: { delay: 180, tolerance: 5 },
        }),
        useSensor(KeyboardSensor)
    )

    const clearOptimisticStage = (dealId: string) => {
        setOptimisticStages((prev) => {
            if (!(dealId in prev)) return prev
            const next = { ...prev }
            delete next[dealId]
            return next
        })
    }

    const moveDealToStage = async (dealId: string, nextStage: DealStage) => {
        const current = deals.find((d) => d.id === dealId)
        if (!current || current.stage === nextStage) return

        setOptimisticStages((prev) => ({ ...prev, [dealId]: nextStage }))

        try {
            const response = await fetch(`/api/deals/${dealId}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ stage: nextStage }),
            })

            if (!response.ok) {
                const err = await response.json().catch(() => null)
                clearOptimisticStage(dealId)
                toast({
                    title: "No se pudo mover la oportunidad",
                    description: err?.error || "Se restauró la etapa anterior.",
                    variant: "error",
                })
                return
            }

            toast({
                title: "Etapa actualizada",
                description: `"${current.title}" movida a ${DEAL_STAGE_MAP[nextStage].label}.`,
                variant: "success",
            })
            startTransition(() => {
                router.refresh()
                clearOptimisticStage(dealId)
            })
        } catch (error) {
            console.error("Error moving deal stage:", error)
            clearOptimisticStage(dealId)
            toast({
                title: "Error de conexión",
                description: "No se pudo actualizar la etapa; se restauró la posición original.",
                variant: "error",
            })
        }
    }

    const handleDragStart = (event: DragStartEvent) => {
        const dragged = deals.find((d) => d.id === String(event.active.id)) ?? null
        setActiveDeal(dragged)
    }

    const handleDragEnd = (event: DragEndEvent) => {
        setActiveDeal(null)
        const { active, over } = event
        if (!over) return

        const dealId = String(active.id)
        const targetStage = String(over.id) as DealStage
        if (!DEAL_STAGE_MAP[targetStage]) return

        void moveDealToStage(dealId, targetStage)
    }

    const handleOpenQuote = async (deal: DealDTO) => {
        const latestSummary = deal.quotes[0]
        if (!latestSummary) return
        try {
            const response = await fetch(`/api/cotizaciones/${latestSummary.id}`)
            if (response.ok) {
                const fullQuote = (await response.json()) as QuoteDTO
                setSelectedQuote(fullQuote)
                setQuoteDetailOpen(true)
            } else {
                toast({
                    title: "No se pudo abrir la cotización",
                    variant: "error",
                })
            }
        } catch (error) {
            console.error("Error loading quote detail:", error)
            toast({
                title: "Error de conexión",
                description: "No se pudo cargar el detalle de la cotización.",
                variant: "error",
            })
        }
    }

    const handleEditDeal = (deal: DealDTO) => {
        setEditingDeal(deal)
        setIsFormOpen(true)
    }

    const handleRequestDelete = (deal: DealDTO) => {
        setDealToDelete({
            id: deal.id,
            title: deal.title,
            quoteCount: deal._count.quotes,
            invoiceCount: deal._count.invoices,
        })
        setDeleteOpen(true)
    }

    return (
        <div className="flex h-[calc(100vh-5.5rem)] md:h-[calc(100vh-3rem)] min-h-[580px] flex-col gap-4">
            <header className="flex shrink-0 flex-col items-start gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                <h1 className="whitespace-nowrap text-xl font-semibold tracking-tight text-slate-900">
                    Pipeline de Ventas
                </h1>
                <span className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium tabular-nums text-slate-500 shadow-sm">
                    {initialData.total}{" "}
                    {initialData.total === 1 ? "oportunidad" : "oportunidades"}
                </span>
            </header>

            <div className="flex shrink-0 flex-col gap-3 border-b border-slate-200 pb-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="relative w-full sm:max-w-[280px]">
                    <label htmlFor="pipeline-search" className="sr-only">
                        Buscar oportunidades
                    </label>
                    <Search
                        aria-hidden="true"
                        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                    />
                    <Input
                        id="pipeline-search"
                        placeholder="Buscar por título o cliente..."
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        className="h-9 rounded-lg border-slate-200 bg-white pl-9 pr-3 text-sm shadow-none placeholder:text-slate-400 focus-visible:ring-2 focus-visible:ring-blue-500/20"
                    />
                </div>

                <Button
                    onClick={() => {
                        setEditingDeal(null)
                        setIsFormOpen(true)
                    }}
                    className="h-9 rounded-lg bg-blue-600 px-3.5 text-xs font-semibold text-white shadow-sm hover:bg-blue-700"
                >
                    <Plus className="mr-1.5 h-4 w-4" />
                    Nueva Oportunidad
                </Button>
            </div>

            <DndContext
                id="pipeline-dnd-context"
                sensors={sensors}
                collisionDetection={closestCorners}
                onDragStart={handleDragStart}
                onDragEnd={handleDragEnd}
                onDragCancel={() => setActiveDeal(null)}
            >
                <div
                    className={cn(
                        "min-h-0 flex-1 overflow-x-auto pb-1",
                        isPending && "opacity-70 transition-opacity"
                    )}
                    role="region"
                    aria-label="Tablero de oportunidades"
                >
                    <div className="grid h-full min-w-[1280px] grid-cols-6 gap-3">
                        {DEAL_STAGES.map((stage) => (
                            <DroppableStageColumn
                                key={stage.value}
                                stage={stage}
                                deals={deals.filter((d) => d.stage === stage.value)}
                                onOpenQuote={handleOpenQuote}
                                onEdit={handleEditDeal}
                                onDelete={handleRequestDelete}
                                onMoveStage={moveDealToStage}
                            />
                        ))}
                    </div>
                </div>

                <DragOverlay>
                    {activeDeal ? (
                        <div className="w-[210px]">
                            <DealCardContent
                                deal={activeDeal}
                                isDraggingOverlay
                                onOpenQuote={handleOpenQuote}
                                onEdit={handleEditDeal}
                                onDelete={handleRequestDelete}
                                onMoveStage={moveDealToStage}
                            />
                        </div>
                    ) : null}
                </DragOverlay>
            </DndContext>

            <DealFormDialog
                open={isFormOpen}
                onOpenChange={setIsFormOpen}
                deal={editingDeal}
                clients={clients}
                onSuccess={() => router.refresh()}
            />

            <DealDeleteDialog
                deal={dealToDelete}
                open={deleteOpen}
                onOpenChange={(open) => {
                    setDeleteOpen(open)
                    if (!open) setDealToDelete(null)
                }}
                onDeleted={() => router.refresh()}
            />

            <QuoteDetailDialog
                quote={selectedQuote}
                open={quoteDetailOpen}
                onOpenChange={setQuoteDetailOpen}
                onStatusChange={() => router.refresh()}
                onDelete={() => router.refresh()}
            />
        </div>
    )
}
