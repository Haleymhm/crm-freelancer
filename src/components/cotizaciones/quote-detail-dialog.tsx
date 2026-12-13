"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog"
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { useToast } from "@/components/ui/toast"
import { EmailComposer } from "@/components/correos/email-composer"
import { QuoteStatusBadge } from "./quote-status-badge"
import { formatCurrency, formatDate } from "@/lib/utils"
import { Trash2, SendHorizontal, CheckCircle, XCircle, FileDown, Mail } from "lucide-react"
import type { QuoteStatus } from "@prisma/client"
import type { LineItemDTO, QuoteDTO } from "@/types/crm"

export type QuoteDialogData = Omit<QuoteDTO, "dealId" | "taxRate" | "updatedAt" | "deal"> & {
    taxRate?: number
    deal: {
        id: string
        title: string
        client: { id?: string; name: string; type?: string } | null
    }
}

interface QuoteDetailDialogProps {
    quote: QuoteDialogData | null
    open: boolean
    onOpenChange: (open: boolean) => void
    onStatusChange: () => void
    onDelete: () => void
}

export function QuoteDetailDialog({
    quote,
    open,
    onOpenChange,
    onStatusChange,
    onDelete,
}: QuoteDetailDialogProps) {
    const [actionLoading, setActionLoading] = useState(false)
    const [exportLoading, setExportLoading] = useState(false)
    const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false)
    const [emailOpen, setEmailOpen] = useState(false)
    const { toast } = useToast()

    if (!quote) return null

    const changeStatus = async (status: QuoteStatus) => {
        setActionLoading(true)
        try {
            const res = await fetch(`/api/cotizaciones/${quote.id}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ status }),
            })
            if (res.ok) {
                toast({
                    title: "Estado actualizado",
                    description: `Cotización marcada como ${status.toLowerCase()}.`,
                    variant: "success",
                })
                onStatusChange()
                onOpenChange(false)
            } else {
                const err = await res.json().catch(() => null)
                toast({
                    title: "No se pudo actualizar la cotización",
                    description: err?.error || "Intenta nuevamente.",
                    variant: "error",
                })
            }
        } catch (e) {
            console.error("Error changing status:", e)
            toast({
                title: "Error de conexión",
                description: "No se pudo actualizar el estado de la cotización.",
                variant: "error",
            })
        } finally {
            setActionLoading(false)
        }
    }

    const handleDelete = async () => {
        setActionLoading(true)
        try {
            const res = await fetch(`/api/cotizaciones/${quote.id}`, { method: "DELETE" })
            if (res.ok) {
                setConfirmDeleteOpen(false)
                toast({
                    title: "Cotización eliminada",
                    variant: "success",
                })
                onDelete()
                onOpenChange(false)
            } else {
                const err = await res.json().catch(() => null)
                toast({
                    title: "No se pudo eliminar la cotización",
                    description: err?.error || "Intenta nuevamente.",
                    variant: "error",
                })
            }
        } catch (e) {
            console.error("Error deleting quote:", e)
            toast({
                title: "Error de conexión",
                description: "No se pudo eliminar la cotización.",
                variant: "error",
            })
        } finally {
            setActionLoading(false)
        }
    }

    const handleExportPdf = async () => {
        setExportLoading(true)
        try {
            const [{ pdf }, { QuotePdf }] = await Promise.all([
                import("@react-pdf/renderer"),
                import("./quote-pdf"),
            ])
            const blob = await pdf(<QuotePdf quote={quote} />).toBlob()
            const url = URL.createObjectURL(blob)
            const link = document.createElement("a")
            link.href = url
            link.download = `${quote.quoteNumber}.pdf`
            document.body.appendChild(link)
            link.click()
            document.body.removeChild(link)
            setTimeout(() => URL.revokeObjectURL(url), 1000)
        } catch (e) {
            console.error("Error exporting PDF:", e)
            toast({
                title: "Error al exportar PDF",
                description: "No se pudo generar el documento PDF.",
                variant: "error",
            })
        } finally {
            setExportLoading(false)
        }
    }

    const clientName = quote.deal.client?.name ?? "Sin cliente"

    return (
        <>
            <Dialog open={open} onOpenChange={onOpenChange}>
                <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
                    <DialogHeader>
                        <div className="flex items-center gap-3">
                            <DialogTitle>{quote.quoteNumber}</DialogTitle>
                            <QuoteStatusBadge status={quote.status} />
                        </div>
                    </DialogHeader>

                    <div className="space-y-5">
                        {/* Info general */}
                        <div className="grid grid-cols-2 gap-3 text-sm">
                            <div>
                                <p className="text-muted-foreground text-xs uppercase tracking-wide mb-0.5">Deal</p>
                                <p className="font-medium">{quote.deal.title}</p>
                            </div>
                            <div>
                                <p className="text-muted-foreground text-xs uppercase tracking-wide mb-0.5">Cliente</p>
                                <p className="font-medium">{clientName}</p>
                            </div>
                            <div>
                                <p className="text-muted-foreground text-xs uppercase tracking-wide mb-0.5">Creada</p>
                                <p>{formatDate(quote.createdAt)}</p>
                            </div>
                            {quote.validUntil && (
                                <div>
                                    <p className="text-muted-foreground text-xs uppercase tracking-wide mb-0.5">Válida hasta</p>
                                    <p>{formatDate(quote.validUntil)}</p>
                                </div>
                            )}
                            {quote.sentAt && (
                                <div>
                                    <p className="text-muted-foreground text-xs uppercase tracking-wide mb-0.5">Enviada</p>
                                    <p>{formatDate(quote.sentAt)}</p>
                                </div>
                            )}
                        </div>

                        {/* Ítems */}
                        <div>
                            <p className="text-sm font-medium mb-2">Ítems</p>
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Descripción</TableHead>
                                        <TableHead className="text-right w-20">Cant.</TableHead>
                                        <TableHead className="text-right w-28">Precio unit.</TableHead>
                                        <TableHead className="text-right w-28">Total</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {(quote.items as LineItemDTO[]).map((item, i) => (
                                        <TableRow key={i}>
                                            <TableCell>{item.description}</TableCell>
                                            <TableCell className="text-right tabular-nums">{item.quantity}</TableCell>
                                            <TableCell className="text-right tabular-nums">
                                                {formatCurrency(Number(item.unitPrice))}
                                            </TableCell>
                                            <TableCell className="text-right tabular-nums">
                                                {formatCurrency(Number(item.total))}
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        </div>

                        {/* Totales */}
                        <div className="rounded-lg border bg-muted/50 p-4 space-y-1.5 text-sm ml-auto max-w-xs">
                            <div className="flex justify-between text-muted-foreground">
                                <span>Subtotal</span>
                                <span className="tabular-nums">{formatCurrency(Number(quote.subtotal))}</span>
                            </div>
                            <div className="flex justify-between text-muted-foreground">
                                <span>Impuesto</span>
                                <span className="tabular-nums">{formatCurrency(Number(quote.tax))}</span>
                            </div>
                            <div className="flex justify-between font-semibold text-base border-t pt-1.5">
                                <span>Total</span>
                                <span className="tabular-nums">{formatCurrency(Number(quote.total))}</span>
                            </div>
                        </div>

                        {/* Notas */}
                        {quote.notes && (
                            <div>
                                <p className="text-sm font-medium mb-1">Notas</p>
                                <p className="text-sm text-muted-foreground whitespace-pre-wrap">{quote.notes}</p>
                            </div>
                        )}

                        {/* Acciones */}
                        <div className="flex flex-wrap gap-2 border-t pt-4">
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={handleExportPdf}
                                disabled={exportLoading}
                            >
                                <FileDown className="h-4 w-4 mr-1.5" />
                                {exportLoading ? "Generando PDF..." : "Exportar PDF"}
                            </Button>
                            {(quote.status === "BORRADOR" || quote.status === "ENVIADA") && (
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() => setEmailOpen(true)}
                                >
                                    <Mail className="h-4 w-4 mr-1.5" />
                                    Enviar por correo
                                </Button>
                            )}
                            {quote.status === "BORRADOR" && (
                                <>
                                    <Button
                                        type="button"
                                        variant="default"
                                        size="sm"
                                        onClick={() => changeStatus("ENVIADA")}
                                        disabled={actionLoading}
                                    >
                                        <SendHorizontal className="h-4 w-4 mr-1.5" />
                                        Marcar como Enviada
                                    </Button>
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        disabled={actionLoading}
                                        onClick={() => setConfirmDeleteOpen(true)}
                                    >
                                        <Trash2 className="h-4 w-4 mr-1.5 text-red-500" />
                                        Eliminar
                                    </Button>
                                </>
                            )}
                            {quote.status === "ENVIADA" && (
                                <>
                                    <Button
                                        type="button"
                                        variant="default"
                                        size="sm"
                                        className="bg-green-600 hover:bg-green-700"
                                        onClick={() => changeStatus("ACEPTADA")}
                                        disabled={actionLoading}
                                    >
                                        <CheckCircle className="h-4 w-4 mr-1.5" />
                                        Marcar como Aceptada
                                    </Button>
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        onClick={() => changeStatus("RECHAZADA")}
                                        disabled={actionLoading}
                                    >
                                        <XCircle className="h-4 w-4 mr-1.5 text-red-500" />
                                        Marcar como Rechazada
                                    </Button>
                                </>
                            )}
                        </div>
                    </div>
                </DialogContent>
            </Dialog>

            <EmailComposer
                open={emailOpen}
                onOpenChange={setEmailOpen}
                endpoint={`/api/cotizaciones/${quote.id}/enviar`}
                title="Enviar cotización"
                description="Se adjuntará el PDF y la cotización quedará marcada como enviada."
                submitLabel="Enviar cotización"
                defaultSubject={`Cotización ${quote.quoteNumber} — ${quote.deal.title}`}
                allowEmptyFields
                onSuccess={() => {
                    onStatusChange()
                    onOpenChange(false)
                }}
            />

            <ConfirmDialog
                open={confirmDeleteOpen}
                onOpenChange={setConfirmDeleteOpen}
                title="Eliminar cotización"
                description={`¿Seguro que deseas eliminar la cotización ${quote.quoteNumber}? Esta acción no se puede deshacer.`}
                confirmLabel="Eliminar"
                loading={actionLoading}
                onConfirm={handleDelete}
            />
        </>
    )
}
