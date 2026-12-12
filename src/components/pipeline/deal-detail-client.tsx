"use client"

import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import type { DealStage } from "@prisma/client"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select"
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table"
import { EmptyState } from "@/components/ui/empty-state"
import { useToast } from "@/components/ui/toast"
import { DealFormDialog } from "@/components/pipeline/deal-form-dialog"
import { DealDeleteDialog } from "@/components/pipeline/deal-delete-dialog"
import { InteractionForm } from "@/components/interacciones/interaction-form"
import { InteractionList } from "@/components/interacciones/interaction-list"
import { ReminderForm } from "@/components/recordatorios/reminder-form"
import { ReminderList } from "@/components/recordatorios/reminder-list"
import { QuoteForm } from "@/components/cotizaciones/quote-form"
import { QuoteDetailDialog } from "@/components/cotizaciones/quote-detail-dialog"
import { QuoteStatusBadge } from "@/components/cotizaciones/quote-status-badge"
import { InvoiceForm } from "@/components/facturas/invoice-form"
import { InvoiceDetailDialog } from "@/components/facturas/invoice-detail-dialog"
import { InvoiceStatusBadge } from "@/components/facturas/invoice-status-badge"
import { DEAL_STAGE_MAP, DEAL_STAGES } from "@/lib/stages"
import { formatCurrency, formatDate } from "@/lib/utils"
import {
    ArrowLeft,
    Bell,
    Calendar,
    Edit2,
    FileText,
    MessageSquare,
    Plus,
    Receipt,
    Trash2,
    UserRound,
} from "lucide-react"
import type {
    ClientOptionDTO,
    DealDetailDTO,
    InvoiceDTO,
    QuoteDTO,
} from "@/types/crm"

interface DealDetailClientProps {
    deal: DealDetailDTO
    clients: ClientOptionDTO[]
}

export function DealDetailClient({ deal, clients }: DealDetailClientProps) {
    const router = useRouter()
    const { toast } = useToast()

    const [stageUpdating, setStageUpdating] = useState(false)
    const [editOpen, setEditOpen] = useState(false)
    const [deleteOpen, setDeleteOpen] = useState(false)

    const [interactionFormOpen, setInteractionFormOpen] = useState(false)
    const [reminderFormOpen, setReminderFormOpen] = useState(false)
    const [quoteFormOpen, setQuoteFormOpen] = useState(false)
    const [invoiceFormOpen, setInvoiceFormOpen] = useState(false)

    const [selectedQuote, setSelectedQuote] = useState<QuoteDTO | null>(null)
    const [quoteDetailOpen, setQuoteDetailOpen] = useState(false)
    const [selectedInvoice, setSelectedInvoice] = useState<InvoiceDTO | null>(null)
    const [invoiceDetailOpen, setInvoiceDetailOpen] = useState(false)

    const stageInfo = DEAL_STAGE_MAP[deal.stage]
    const pendingRemindersCount = deal.reminders.filter((r) => !r.completed).length
    const dealOptions = [{ id: deal.id, title: deal.title }]

    const handleStageChange = async (nextStage: DealStage) => {
        if (nextStage === deal.stage) return
        setStageUpdating(true)
        try {
            const response = await fetch(`/api/deals/${deal.id}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ stage: nextStage }),
            })
            if (response.ok) {
                toast({
                    title: "Etapa actualizada",
                    description: `Movido a ${DEAL_STAGE_MAP[nextStage].label}.`,
                    variant: "success",
                })
                router.refresh()
            } else {
                const err = await response.json().catch(() => null)
                toast({
                    title: "No se pudo cambiar la etapa",
                    description: err?.error || "Intenta nuevamente.",
                    variant: "error",
                })
            }
        } catch (error) {
            console.error("Error updating deal stage:", error)
            toast({
                title: "Error de conexión",
                description: "No se pudo cambiar la etapa.",
                variant: "error",
            })
        } finally {
            setStageUpdating(false)
        }
    }

    return (
        <div className="space-y-6">
            {/* Breadcrumb + Acciones */}
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div className="space-y-2">
                    <Link
                        href="/pipeline"
                        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
                    >
                        <ArrowLeft className="h-4 w-4" />
                        Volver al Pipeline
                    </Link>
                    <div className="flex flex-wrap items-center gap-3">
                        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
                            {deal.title}
                        </h1>
                        <Badge variant="outline" className={stageInfo.badgeClass}>
                            <span
                                aria-hidden="true"
                                className={`mr-1.5 h-2 w-2 rounded-full ${stageInfo.color}`}
                            />
                            {stageInfo.label}
                        </Badge>
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    <Select
                        value={deal.stage}
                        onValueChange={(value) => handleStageChange(value as DealStage)}
                        disabled={stageUpdating}
                    >
                        <SelectTrigger
                            aria-label="Cambiar etapa del deal"
                            className="w-[190px]"
                        >
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                            {DEAL_STAGES.map((stage) => (
                                <SelectItem key={stage.value} value={stage.value}>
                                    {stage.label}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>

                    <Button
                        type="button"
                        variant="outline"
                        onClick={() => setEditOpen(true)}
                    >
                        <Edit2 className="mr-2 h-4 w-4" />
                        Editar
                    </Button>
                    <Button
                        type="button"
                        variant="destructive"
                        onClick={() => setDeleteOpen(true)}
                    >
                        <Trash2 className="mr-2 h-4 w-4" />
                        Eliminar
                    </Button>
                </div>
            </div>

            {/* Tarjetas resumen */}
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Card>
                    <CardHeader className="pb-2">
                        <CardTitle className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                            Valor estimado
                        </CardTitle>
                    </CardHeader>
                    <CardContent>
                        <p className="text-2xl font-bold tabular-nums">
                            {formatCurrency(deal.value)}
                        </p>
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader className="pb-2">
                        <CardTitle className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                            Cliente
                        </CardTitle>
                    </CardHeader>
                    <CardContent>
                        {deal.client ? (
                            <Link
                                href={`/clientes/${deal.client.id}`}
                                className="inline-flex items-center gap-1.5 text-base font-semibold text-primary hover:underline"
                            >
                                <UserRound className="h-4 w-4 shrink-0" />
                                <span className="truncate">{deal.client.name}</span>
                            </Link>
                        ) : (
                            <p className="text-sm text-muted-foreground">Sin cliente asignado</p>
                        )}
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader className="pb-2">
                        <CardTitle className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                            Cierre estimado
                        </CardTitle>
                    </CardHeader>
                    <CardContent>
                        <p className="inline-flex items-center gap-1.5 text-base font-semibold">
                            <Calendar className="h-4 w-4 text-muted-foreground" />
                            {deal.expectedCloseDate ? formatDate(deal.expectedCloseDate) : "Sin fecha"}
                        </p>
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader className="pb-2">
                        <CardTitle className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                            Documentos y seguimiento
                        </CardTitle>
                    </CardHeader>
                    <CardContent className="text-sm text-muted-foreground space-y-0.5">
                        <p>
                            {deal.quotes.length} cotizaciones · {deal.invoices.length} facturas
                        </p>
                        <p>
                            {deal.interactions.length} interacciones · {pendingRemindersCount} pendientes
                        </p>
                    </CardContent>
                </Card>
            </div>

            {/* Pestañas */}
            <Tabs defaultValue="info" className="space-y-4">
                <TabsList className="flex h-auto flex-wrap justify-start gap-1">
                    <TabsTrigger value="info">Información</TabsTrigger>
                    <TabsTrigger value="interacciones">
                        Interacciones ({deal.interactions.length})
                    </TabsTrigger>
                    <TabsTrigger value="recordatorios">
                        Recordatorios ({deal.reminders.length})
                    </TabsTrigger>
                    <TabsTrigger value="cotizaciones">
                        Cotizaciones ({deal.quotes.length})
                    </TabsTrigger>
                    <TabsTrigger value="facturas">
                        Facturas ({deal.invoices.length})
                    </TabsTrigger>
                </TabsList>

                {/* Información general */}
                <TabsContent value="info">
                    <Card>
                        <CardHeader>
                            <CardTitle>Detalles de la oportunidad</CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-4">
                            <div>
                                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground mb-1">
                                    Descripción
                                </p>
                                {deal.description ? (
                                    <p className="text-sm whitespace-pre-wrap leading-relaxed">
                                        {deal.description}
                                    </p>
                                ) : (
                                    <p className="text-sm text-muted-foreground">
                                        Sin descripción registrada.
                                    </p>
                                )}
                            </div>

                            <div className="grid gap-4 border-t pt-4 sm:grid-cols-3 text-sm">
                                <div>
                                    <p className="text-xs text-muted-foreground">Fecha de creación</p>
                                    <p className="font-medium">{formatDate(deal.createdAt)}</p>
                                </div>
                                <div>
                                    <p className="text-xs text-muted-foreground">Última actualización</p>
                                    <p className="font-medium">{formatDate(deal.updatedAt)}</p>
                                </div>
                                <div>
                                    <p className="text-xs text-muted-foreground">Fecha de cierre</p>
                                    <p className="font-medium">
                                        {deal.closedAt ? formatDate(deal.closedAt) : "Aún abierta"}
                                    </p>
                                </div>
                            </div>
                        </CardContent>
                    </Card>
                </TabsContent>

                {/* Interacciones */}
                <TabsContent value="interacciones">
                    <Card>
                        <CardHeader className="flex flex-row items-center justify-between space-y-0">
                            <CardTitle>Historial de Interacciones</CardTitle>
                            <Button
                                type="button"
                                size="sm"
                                onClick={() => setInteractionFormOpen(true)}
                            >
                                <Plus className="mr-1.5 h-4 w-4" />
                                Registrar Interacción
                            </Button>
                        </CardHeader>
                        <CardContent>
                            {deal.interactions.length === 0 ? (
                                <EmptyState
                                    icon={MessageSquare}
                                    title="Sin interacciones registradas"
                                    description="Registra llamadas, correos, reuniones o notas vinculadas a esta oportunidad."
                                    action={
                                        <Button
                                            type="button"
                                            size="sm"
                                            onClick={() => setInteractionFormOpen(true)}
                                        >
                                            <Plus className="mr-1.5 h-4 w-4" />
                                            Registrar primera interacción
                                        </Button>
                                    }
                                />
                            ) : (
                                <InteractionList
                                    interactions={deal.interactions}
                                    onDelete={() => router.refresh()}
                                />
                            )}
                        </CardContent>
                    </Card>
                </TabsContent>

                {/* Recordatorios */}
                <TabsContent value="recordatorios">
                    <Card>
                        <CardHeader className="flex flex-row items-center justify-between space-y-0">
                            <CardTitle>Recordatorios de Seguimiento</CardTitle>
                            <Button
                                type="button"
                                size="sm"
                                onClick={() => setReminderFormOpen(true)}
                            >
                                <Plus className="mr-1.5 h-4 w-4" />
                                Nuevo Recordatorio
                            </Button>
                        </CardHeader>
                        <CardContent>
                            {deal.reminders.length === 0 ? (
                                <EmptyState
                                    icon={Bell}
                                    title="Sin recordatorios"
                                    description="Programa próximos seguimientos para no perder de vista esta oportunidad."
                                    action={
                                        <Button
                                            type="button"
                                            size="sm"
                                            onClick={() => setReminderFormOpen(true)}
                                        >
                                            <Plus className="mr-1.5 h-4 w-4" />
                                            Crear primer recordatorio
                                        </Button>
                                    }
                                />
                            ) : (
                                <ReminderList
                                    reminders={deal.reminders}
                                    onComplete={() => router.refresh()}
                                    onDelete={() => router.refresh()}
                                />
                            )}
                        </CardContent>
                    </Card>
                </TabsContent>

                {/* Cotizaciones */}
                <TabsContent value="cotizaciones">
                    <Card>
                        <CardHeader className="flex flex-row items-center justify-between space-y-0">
                            <CardTitle>Cotizaciones</CardTitle>
                            <Button
                                type="button"
                                size="sm"
                                onClick={() => setQuoteFormOpen(true)}
                            >
                                <Plus className="mr-1.5 h-4 w-4" />
                                Nueva Cotización
                            </Button>
                        </CardHeader>
                        <CardContent>
                            {deal.quotes.length === 0 ? (
                                <EmptyState
                                    icon={FileText}
                                    title="Sin cotizaciones"
                                    description="Crea una cotización formal para esta oportunidad."
                                    action={
                                        <Button
                                            type="button"
                                            size="sm"
                                            onClick={() => setQuoteFormOpen(true)}
                                        >
                                            <Plus className="mr-1.5 h-4 w-4" />
                                            Crear cotización
                                        </Button>
                                    }
                                />
                            ) : (
                                <div className="rounded-md border overflow-x-auto">
                                    <Table>
                                        <TableHeader>
                                            <TableRow>
                                                <TableHead>Nro.</TableHead>
                                                <TableHead>Estado</TableHead>
                                                <TableHead className="text-right">Total</TableHead>
                                                <TableHead>Válida hasta</TableHead>
                                                <TableHead className="text-right">Creada</TableHead>
                                            </TableRow>
                                        </TableHeader>
                                        <TableBody>
                                            {deal.quotes.map((quote) => (
                                                <TableRow
                                                    key={quote.id}
                                                    className="cursor-pointer hover:bg-muted/50"
                                                    onClick={() => {
                                                        setSelectedQuote(quote)
                                                        setQuoteDetailOpen(true)
                                                    }}
                                                >
                                                    <TableCell className="font-mono text-sm font-medium">
                                                        {quote.quoteNumber}
                                                    </TableCell>
                                                    <TableCell>
                                                        <QuoteStatusBadge status={quote.status} />
                                                    </TableCell>
                                                    <TableCell className="text-right tabular-nums font-semibold">
                                                        {formatCurrency(quote.total)}
                                                    </TableCell>
                                                    <TableCell className="text-muted-foreground">
                                                        {quote.validUntil
                                                            ? formatDate(quote.validUntil)
                                                            : "—"}
                                                    </TableCell>
                                                    <TableCell className="text-right text-muted-foreground">
                                                        {formatDate(quote.createdAt)}
                                                    </TableCell>
                                                </TableRow>
                                            ))}
                                        </TableBody>
                                    </Table>
                                </div>
                            )}
                        </CardContent>
                    </Card>
                </TabsContent>

                {/* Facturas */}
                <TabsContent value="facturas">
                    <Card>
                        <CardHeader className="flex flex-row items-center justify-between space-y-0">
                            <CardTitle>Facturas</CardTitle>
                            <Button
                                type="button"
                                size="sm"
                                onClick={() => setInvoiceFormOpen(true)}
                            >
                                <Plus className="mr-1.5 h-4 w-4" />
                                Nueva Factura
                            </Button>
                        </CardHeader>
                        <CardContent>
                            {deal.invoices.length === 0 ? (
                                <EmptyState
                                    icon={Receipt}
                                    title="Sin facturas"
                                    description="Emite una factura asociada a esta oportunidad o a una cotización aceptada."
                                    action={
                                        <Button
                                            type="button"
                                            size="sm"
                                            onClick={() => setInvoiceFormOpen(true)}
                                        >
                                            <Plus className="mr-1.5 h-4 w-4" />
                                            Crear factura
                                        </Button>
                                    }
                                />
                            ) : (
                                <div className="rounded-md border overflow-x-auto">
                                    <Table>
                                        <TableHeader>
                                            <TableRow>
                                                <TableHead>Nro.</TableHead>
                                                <TableHead>Estado</TableHead>
                                                <TableHead className="text-right">Total</TableHead>
                                                <TableHead>Vencimiento</TableHead>
                                                <TableHead className="text-right">Acciones</TableHead>
                                            </TableRow>
                                        </TableHeader>
                                        <TableBody>
                                            {deal.invoices.map((inv) => (
                                                <TableRow key={inv.id}>
                                                    <TableCell className="font-mono text-sm font-medium">
                                                        {inv.invoiceNumber}
                                                    </TableCell>
                                                    <TableCell>
                                                        <InvoiceStatusBadge status={inv.status} />
                                                    </TableCell>
                                                    <TableCell className="text-right tabular-nums font-semibold">
                                                        {formatCurrency(inv.total)}
                                                    </TableCell>
                                                    <TableCell>{formatDate(inv.dueDate)}</TableCell>
                                                    <TableCell className="text-right">
                                                        <Button
                                                            type="button"
                                                            variant="ghost"
                                                            size="sm"
                                                            onClick={() => {
                                                                setSelectedInvoice(inv)
                                                                setInvoiceDetailOpen(true)
                                                            }}
                                                        >
                                                            Ver detalle
                                                        </Button>
                                                    </TableCell>
                                                </TableRow>
                                            ))}
                                        </TableBody>
                                    </Table>
                                </div>
                            )}
                        </CardContent>
                    </Card>
                </TabsContent>
            </Tabs>

            {/* Modales */}
            <DealFormDialog
                open={editOpen}
                onOpenChange={setEditOpen}
                deal={deal}
                clients={clients}
                onSuccess={() => router.refresh()}
            />

            <DealDeleteDialog
                deal={{
                    id: deal.id,
                    title: deal.title,
                    quoteCount: deal.quotes.length,
                    invoiceCount: deal.invoices.length,
                }}
                open={deleteOpen}
                onOpenChange={setDeleteOpen}
                onDeleted={() => router.push("/pipeline")}
            />

            <InteractionForm
                open={interactionFormOpen}
                onOpenChange={setInteractionFormOpen}
                preselectedDealId={deal.id}
                preselectedClientId={deal.clientId ?? undefined}
                clients={clients}
                deals={dealOptions}
                onSuccess={() => router.refresh()}
            />

            <ReminderForm
                open={reminderFormOpen}
                onOpenChange={setReminderFormOpen}
                preselectedDealId={deal.id}
                deals={dealOptions}
                onSuccess={() => router.refresh()}
            />

            <QuoteForm
                open={quoteFormOpen}
                onOpenChange={setQuoteFormOpen}
                preselectedDealId={deal.id}
                deals={dealOptions}
                onSuccess={() => router.refresh()}
            />

            <QuoteDetailDialog
                quote={selectedQuote}
                open={quoteDetailOpen}
                onOpenChange={setQuoteDetailOpen}
                onStatusChange={() => router.refresh()}
                onDelete={() => router.refresh()}
            />

            <InvoiceForm
                open={invoiceFormOpen}
                onOpenChange={setInvoiceFormOpen}
                preselectedDealId={deal.id}
                deals={dealOptions}
                onSuccess={() => router.refresh()}
            />

            <InvoiceDetailDialog
                invoice={selectedInvoice}
                open={invoiceDetailOpen}
                onOpenChange={setInvoiceDetailOpen}
                onStatusChange={() => router.refresh()}
                onDelete={() => router.refresh()}
            />
        </div>
    )
}
