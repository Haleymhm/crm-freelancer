"use client"

import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table"
import { EmptyState } from "@/components/ui/empty-state"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { useToast } from "@/components/ui/toast"
import { ClientForm } from "@/components/clientes/client-form"
import { InteractionForm } from "@/components/interacciones/interaction-form"
import { InteractionList } from "@/components/interacciones/interaction-list"
import { QuoteDetailDialog } from "@/components/cotizaciones/quote-detail-dialog"
import { QuoteStatusBadge } from "@/components/cotizaciones/quote-status-badge"
import { InvoiceDetailDialog } from "@/components/facturas/invoice-detail-dialog"
import { InvoiceStatusBadge } from "@/components/facturas/invoice-status-badge"
import { DEAL_STAGE_MAP } from "@/lib/stages"
import { formatCurrency, formatDate } from "@/lib/utils"
import {
    ArrowLeft,
    Building2,
    Edit2,
    FileText,
    Globe,
    Kanban,
    Mail,
    MapPin,
    MessageSquare,
    Phone,
    Plus,
    Receipt,
    Trash2,
    User,
} from "lucide-react"
import type { ClientDetailDTO, InvoiceDTO, QuoteDTO } from "@/types/crm"

interface ClientDetailClientProps {
    detail: ClientDetailDTO
}

export function ClientDetailClient({ detail }: ClientDetailClientProps) {
    const router = useRouter()
    const { toast } = useToast()
    const { client, deals, quotes, invoices, interactions } = detail

    const [editOpen, setEditOpen] = useState(false)
    const [deleteOpen, setDeleteOpen] = useState(false)
    const [deleting, setDeleting] = useState(false)
    const [interactionOpen, setInteractionOpen] = useState(false)
    const [selectedQuote, setSelectedQuote] = useState<QuoteDTO | null>(null)
    const [quoteOpen, setQuoteOpen] = useState(false)
    const [selectedInvoice, setSelectedInvoice] = useState<InvoiceDTO | null>(null)
    const [invoiceOpen, setInvoiceOpen] = useState(false)

    const totalDealsValue = deals.reduce((sum, d) => sum + d.value, 0)
    const totalInvoiced = invoices
        .filter((inv) => inv.status !== "CANCELADA")
        .reduce((sum, inv) => sum + inv.total, 0)

    const handleDelete = async () => {
        setDeleting(true)
        try {
            const response = await fetch(`/api/clientes/${client.id}`, {
                method: "DELETE",
            })
            if (response.ok) {
                toast({
                    title: "Cliente eliminado",
                    description: `${client.name} fue eliminado correctamente.`,
                    variant: "success",
                })
                router.push("/clientes")
            } else {
                const err = await response.json().catch(() => null)
                toast({
                    title: "No se pudo eliminar el cliente",
                    description: err?.error || "Intenta nuevamente.",
                    variant: "error",
                })
            }
        } catch (error) {
            console.error("Error deleting client:", error)
            toast({
                title: "Error de conexión",
                description: "No se pudo eliminar el cliente.",
                variant: "error",
            })
        } finally {
            setDeleting(false)
        }
    }

    return (
        <div className="space-y-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div className="space-y-2">
                    <Link
                        href="/clientes"
                        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
                    >
                        <ArrowLeft className="h-4 w-4" />
                        Volver a Clientes
                    </Link>
                    <div className="flex flex-wrap items-center gap-3">
                        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
                            {client.name}
                        </h1>
                        <Badge
                            variant={client.type === "EMPRESA" ? "secondary" : "outline"}
                            className="gap-1"
                        >
                            {client.type === "EMPRESA" ? (
                                <Building2 aria-hidden="true" className="h-3.5 w-3.5" />
                            ) : (
                                <User aria-hidden="true" className="h-3.5 w-3.5" />
                            )}
                            {client.type === "EMPRESA" ? "Empresa" : "Persona"}
                        </Badge>
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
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

            {/* Datos de contacto y resumen */}
            <div className="grid gap-4 md:grid-cols-3">
                <Card className="md:col-span-2">
                    <CardHeader>
                        <CardTitle>Información de contacto</CardTitle>
                    </CardHeader>
                    <CardContent className="grid gap-4 sm:grid-cols-2 text-sm">
                        <div>
                            <p className="text-xs text-muted-foreground">RUT / RUN / DNI</p>
                            <p className="font-medium">{client.taxId || "—"}</p>
                        </div>
                        {client.type === "EMPRESA" && (
                            <div>
                                <p className="text-xs text-muted-foreground">Persona de contacto</p>
                                <p className="font-medium">{client.contactName || "—"}</p>
                            </div>
                        )}
                        <div className="flex items-center gap-2">
                            <Mail className="h-4 w-4 text-muted-foreground shrink-0" />
                            <span>{client.email || "Sin email"}</span>
                        </div>
                        <div className="flex items-center gap-2">
                            <Phone className="h-4 w-4 text-muted-foreground shrink-0" />
                            <span>{client.phone || "Sin teléfono"}</span>
                        </div>
                        <div className="flex items-center gap-2">
                            <Globe className="h-4 w-4 text-muted-foreground shrink-0" />
                            <span>{client.website || "Sin sitio web"}</span>
                        </div>
                        <div className="flex items-center gap-2">
                            <MapPin className="h-4 w-4 text-muted-foreground shrink-0" />
                            <span>{client.address || "Sin dirección"}</span>
                        </div>
                        {client.notes && (
                            <div className="sm:col-span-2 border-t pt-3">
                                <p className="text-xs text-muted-foreground mb-1">Notas</p>
                                <p className="whitespace-pre-wrap text-muted-foreground">
                                    {client.notes}
                                </p>
                            </div>
                        )}
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader>
                        <CardTitle>Resumen 360°</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-3 text-sm">
                        <div className="flex justify-between">
                            <span className="text-muted-foreground">Oportunidades</span>
                            <span className="font-semibold tabular-nums">{deals.length}</span>
                        </div>
                        <div className="flex justify-between">
                            <span className="text-muted-foreground">Valor en pipeline</span>
                            <span className="font-semibold tabular-nums">
                                {formatCurrency(totalDealsValue)}
                            </span>
                        </div>
                        <div className="flex justify-between">
                            <span className="text-muted-foreground">Cotizaciones</span>
                            <span className="font-semibold tabular-nums">{quotes.length}</span>
                        </div>
                        <div className="flex justify-between">
                            <span className="text-muted-foreground">Facturado</span>
                            <span className="font-semibold tabular-nums">
                                {formatCurrency(totalInvoiced)}
                            </span>
                        </div>
                    </CardContent>
                </Card>
            </div>

            <Tabs defaultValue="deals" className="space-y-4">
                <TabsList className="flex h-auto flex-wrap justify-start gap-1">
                    <TabsTrigger value="deals">Oportunidades ({deals.length})</TabsTrigger>
                    <TabsTrigger value="interacciones">
                        Interacciones ({interactions.length})
                    </TabsTrigger>
                    <TabsTrigger value="cotizaciones">
                        Cotizaciones ({quotes.length})
                    </TabsTrigger>
                    <TabsTrigger value="facturas">Facturas ({invoices.length})</TabsTrigger>
                </TabsList>

                <TabsContent value="deals">
                    <Card>
                        <CardHeader className="flex flex-row items-center justify-between space-y-0">
                            <CardTitle>Oportunidades del cliente</CardTitle>
                            <Button asChild size="sm" variant="outline">
                                <Link href="/pipeline">Ir al Pipeline</Link>
                            </Button>
                        </CardHeader>
                        <CardContent>
                            {deals.length === 0 ? (
                                <EmptyState
                                    icon={Kanban}
                                    title="Sin oportunidades"
                                    description="Este cliente aún no tiene oportunidades de negocio asociadas."
                                />
                            ) : (
                                <div className="rounded-md border overflow-x-auto">
                                    <Table>
                                        <TableHeader>
                                            <TableRow>
                                                <TableHead>Título</TableHead>
                                                <TableHead>Etapa</TableHead>
                                                <TableHead className="text-right">Valor</TableHead>
                                                <TableHead>Cierre estimado</TableHead>
                                                <TableHead className="text-right">Documentos</TableHead>
                                            </TableRow>
                                        </TableHeader>
                                        <TableBody>
                                            {deals.map((deal) => {
                                                const stage = DEAL_STAGE_MAP[deal.stage]
                                                return (
                                                    <TableRow key={deal.id}>
                                                        <TableCell className="font-medium">
                                                            <Link
                                                                href={`/pipeline/${deal.id}`}
                                                                className="text-primary hover:underline"
                                                            >
                                                                {deal.title}
                                                            </Link>
                                                        </TableCell>
                                                        <TableCell>
                                                            <Badge variant="outline" className={stage.badgeClass}>
                                                                {stage.label}
                                                            </Badge>
                                                        </TableCell>
                                                        <TableCell className="text-right tabular-nums font-semibold">
                                                            {formatCurrency(deal.value)}
                                                        </TableCell>
                                                        <TableCell className="text-muted-foreground">
                                                            {deal.expectedCloseDate
                                                                ? formatDate(deal.expectedCloseDate)
                                                                : "—"}
                                                        </TableCell>
                                                        <TableCell className="text-right text-muted-foreground text-xs">
                                                            {deal._count.quotes} cot. · {deal._count.invoices} fact.
                                                        </TableCell>
                                                    </TableRow>
                                                )
                                            })}
                                        </TableBody>
                                    </Table>
                                </div>
                            )}
                        </CardContent>
                    </Card>
                </TabsContent>

                <TabsContent value="interacciones">
                    <Card>
                        <CardHeader className="flex flex-row items-center justify-between space-y-0">
                            <CardTitle>Interacciones</CardTitle>
                            <Button
                                type="button"
                                size="sm"
                                onClick={() => setInteractionOpen(true)}
                            >
                                <Plus className="mr-1.5 h-4 w-4" />
                                Registrar Interacción
                            </Button>
                        </CardHeader>
                        <CardContent>
                            {interactions.length === 0 ? (
                                <EmptyState
                                    icon={MessageSquare}
                                    title="Sin interacciones registradas"
                                    description="Registra llamadas, correos o reuniones con este cliente."
                                    action={
                                        <Button
                                            type="button"
                                            size="sm"
                                            onClick={() => setInteractionOpen(true)}
                                        >
                                            <Plus className="mr-1.5 h-4 w-4" />
                                            Registrar interacción
                                        </Button>
                                    }
                                />
                            ) : (
                                <InteractionList
                                    interactions={interactions}
                                    onDelete={() => router.refresh()}
                                />
                            )}
                        </CardContent>
                    </Card>
                </TabsContent>

                <TabsContent value="cotizaciones">
                    <Card>
                        <CardHeader>
                            <CardTitle>Cotizaciones</CardTitle>
                        </CardHeader>
                        <CardContent>
                            {quotes.length === 0 ? (
                                <EmptyState
                                    icon={FileText}
                                    title="Sin cotizaciones"
                                    description="No hay cotizaciones asociadas a los deals de este cliente."
                                />
                            ) : (
                                <div className="rounded-md border overflow-x-auto">
                                    <Table>
                                        <TableHeader>
                                            <TableRow>
                                                <TableHead>Nro.</TableHead>
                                                <TableHead>Deal</TableHead>
                                                <TableHead>Estado</TableHead>
                                                <TableHead className="text-right">Total</TableHead>
                                                <TableHead className="text-right">Creada</TableHead>
                                            </TableRow>
                                        </TableHeader>
                                        <TableBody>
                                            {quotes.map((quote) => (
                                                <TableRow
                                                    key={quote.id}
                                                    className="cursor-pointer hover:bg-muted/50"
                                                    onClick={() => {
                                                        setSelectedQuote(quote)
                                                        setQuoteOpen(true)
                                                    }}
                                                >
                                                    <TableCell className="font-mono text-sm font-medium">
                                                        {quote.quoteNumber}
                                                    </TableCell>
                                                    <TableCell>{quote.deal.title}</TableCell>
                                                    <TableCell>
                                                        <QuoteStatusBadge status={quote.status} />
                                                    </TableCell>
                                                    <TableCell className="text-right tabular-nums font-semibold">
                                                        {formatCurrency(quote.total)}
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

                <TabsContent value="facturas">
                    <Card>
                        <CardHeader>
                            <CardTitle>Facturas</CardTitle>
                        </CardHeader>
                        <CardContent>
                            {invoices.length === 0 ? (
                                <EmptyState
                                    icon={Receipt}
                                    title="Sin facturas"
                                    description="No hay facturas asociadas a los deals de este cliente."
                                />
                            ) : (
                                <div className="rounded-md border overflow-x-auto">
                                    <Table>
                                        <TableHeader>
                                            <TableRow>
                                                <TableHead>Nro.</TableHead>
                                                <TableHead>Deal</TableHead>
                                                <TableHead>Estado</TableHead>
                                                <TableHead className="text-right">Total</TableHead>
                                                <TableHead>Vencimiento</TableHead>
                                                <TableHead className="text-right">Acciones</TableHead>
                                            </TableRow>
                                        </TableHeader>
                                        <TableBody>
                                            {invoices.map((inv) => (
                                                <TableRow key={inv.id}>
                                                    <TableCell className="font-mono text-sm font-medium">
                                                        {inv.invoiceNumber}
                                                    </TableCell>
                                                    <TableCell>{inv.deal.title}</TableCell>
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
                                                                setInvoiceOpen(true)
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

            <ClientForm
                open={editOpen}
                onOpenChange={setEditOpen}
                client={client}
                onSuccess={() => {
                    toast({ title: "Cliente actualizado", variant: "success" })
                    router.refresh()
                }}
            />

            <ConfirmDialog
                open={deleteOpen}
                onOpenChange={setDeleteOpen}
                title="Eliminar cliente"
                description={`¿Seguro que deseas eliminar a "${client.name}"? Los deals asociados quedarán sin cliente asignado.`}
                confirmLabel="Eliminar"
                loading={deleting}
                onConfirm={handleDelete}
            />

            <InteractionForm
                open={interactionOpen}
                onOpenChange={setInteractionOpen}
                preselectedClientId={client.id}
                clients={[{ id: client.id, name: client.name, type: client.type }]}
                deals={deals.map((d) => ({ id: d.id, title: d.title }))}
                onSuccess={() => router.refresh()}
            />

            <QuoteDetailDialog
                quote={selectedQuote}
                open={quoteOpen}
                onOpenChange={setQuoteOpen}
                onStatusChange={() => router.refresh()}
                onDelete={() => router.refresh()}
            />

            <InvoiceDetailDialog
                invoice={selectedInvoice}
                open={invoiceOpen}
                onOpenChange={setInvoiceOpen}
                onStatusChange={() => router.refresh()}
                onDelete={() => router.refresh()}
            />
        </div>
    )
}
