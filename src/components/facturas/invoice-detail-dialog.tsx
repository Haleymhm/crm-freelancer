"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { useToast } from "@/components/ui/toast"
import { EmailComposer } from "@/components/correos/email-composer"
import { InvoiceStatusBadge } from "@/components/facturas/invoice-status-badge"
import { formatCurrency, formatDate } from "@/lib/utils"
import { Trash2, Send, Mail, FileDown } from "lucide-react"
import type { InvoiceStatus } from "@prisma/client"
import type { InvoiceDTO } from "@/types/crm"

export type InvoiceDialogData = Omit<InvoiceDTO, "dealId" | "quoteId" | "taxRate" | "updatedAt" | "deal"> & {
    deal: {
        id: string
        title: string
        client: { id?: string; name: string; type?: string } | null
    }
}

interface InvoiceDetailDialogProps {
    invoice: InvoiceDialogData | null
    open: boolean
    onOpenChange: (open: boolean) => void
    onStatusChange: () => void
    onDelete: () => void
}

export function InvoiceDetailDialog({
    invoice,
    open,
    onOpenChange,
    onStatusChange,
    onDelete,
}: InvoiceDetailDialogProps) {
    const [loading, setLoading] = useState(false)
    const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false)
    const [emailOpen, setEmailOpen] = useState(false)
    const { toast } = useToast()

    if (!invoice) return null

    const handleStatusChange = async (newStatus: InvoiceStatus) => {
        setLoading(true)
        try {
            const body: Record<string, unknown> = { status: newStatus }
            if (newStatus === "PAGADA") {
                body.paidAt = new Date().toISOString()
            }
            const response = await fetch(`/api/facturas/${invoice.id}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(body),
            })
            if (response.ok) {
                toast({
                    title: "Factura actualizada",
                    description: `Estado cambiado a ${newStatus.toLowerCase()}.`,
                    variant: "success",
                })
                onStatusChange()
                onOpenChange(false)
            } else {
                const err = await response.json().catch(() => null)
                toast({
                    title: "No se pudo actualizar la factura",
                    description: err?.error || "Intenta nuevamente.",
                    variant: "error",
                })
            }
        } catch (error) {
            console.error("Error updating invoice:", error)
            toast({
                title: "Error de conexión",
                description: "No se pudo actualizar la factura.",
                variant: "error",
            })
        } finally {
            setLoading(false)
        }
    }

    const handleDelete = async () => {
        setLoading(true)
        try {
            const response = await fetch(`/api/facturas/${invoice.id}`, {
                method: "DELETE",
            })
            if (response.ok) {
                setConfirmDeleteOpen(false)
                toast({
                    title: "Factura eliminada",
                    variant: "success",
                })
                onDelete()
                onOpenChange(false)
            } else {
                const err = await response.json().catch(() => null)
                toast({
                    title: "No se pudo eliminar la factura",
                    description: err?.error || "Intenta nuevamente.",
                    variant: "error",
                })
            }
        } catch (error) {
            console.error("Error deleting invoice:", error)
            toast({
                title: "Error de conexión",
                description: "No se pudo eliminar la factura.",
                variant: "error",
            })
        } finally {
            setLoading(false)
        }
    }

    const clientName = invoice.deal.client?.name ?? "—"

    return (
        <>
            <Dialog open={open} onOpenChange={onOpenChange}>
                <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
                    <DialogHeader>
                        <div className="flex items-center justify-between gap-3 pr-6">
                            <div>
                                <DialogTitle>Factura {invoice.invoiceNumber}</DialogTitle>
                                <DialogDescription>{invoice.deal.title}</DialogDescription>
                            </div>
                            <InvoiceStatusBadge status={invoice.status} />
                        </div>
                    </DialogHeader>

                    <div className="space-y-6">
                        <div className="grid grid-cols-2 gap-4 text-sm">
                            <div>
                                <span className="text-muted-foreground">Cliente:</span>
                                <p className="font-medium">{clientName}</p>
                            </div>
                            <div>
                                <span className="text-muted-foreground">Vencimiento:</span>
                                <p className="font-medium">{formatDate(invoice.dueDate)}</p>
                            </div>
                            <div>
                                <span className="text-muted-foreground">Creada:</span>
                                <p className="font-medium">{formatDate(invoice.createdAt)}</p>
                            </div>
                            {invoice.paidAt && (
                                <div>
                                    <span className="text-muted-foreground">Pagada:</span>
                                    <p className="font-medium">{formatDate(invoice.paidAt)}</p>
                                </div>
                            )}
                            {invoice.sentAt && (
                                <div>
                                    <span className="text-muted-foreground">Enviada:</span>
                                    <p className="font-medium">{formatDate(invoice.sentAt)}</p>
                                </div>
                            )}
                        </div>

                        <div className="rounded-lg border">
                            <div className="grid grid-cols-[1fr_60px_80px_80px] gap-2 px-4 py-2 text-xs font-medium text-muted-foreground bg-muted/50">
                                <span>Descripción</span>
                                <span className="text-right">Cant.</span>
                                <span className="text-right">Precio</span>
                                <span className="text-right">Total</span>
                            </div>
                            {invoice.items.map((item, index) => (
                                <div key={index} className="grid grid-cols-[1fr_60px_80px_80px] gap-2 px-4 py-2 text-sm border-t">
                                    <span className="font-medium">{item.description}</span>
                                    <span className="text-right">{item.quantity}</span>
                                    <span className="text-right">{formatCurrency(Number(item.unitPrice))}</span>
                                    <span className="text-right font-medium">{formatCurrency(Number(item.total))}</span>
                                </div>
                            ))}
                        </div>

                        <div className="rounded-lg border bg-muted/50 p-4 space-y-1.5 text-sm">
                            <div className="flex justify-between text-muted-foreground">
                                <span>Subtotal</span>
                                <span className="tabular-nums">{formatCurrency(Number(invoice.subtotal))}</span>
                            </div>
                            <div className="flex justify-between text-muted-foreground">
                                <span>Impuesto</span>
                                <span className="tabular-nums">{formatCurrency(Number(invoice.tax))}</span>
                            </div>
                            <div className="flex justify-between font-semibold text-base border-t pt-1.5">
                                <span>Total</span>
                                <span className="tabular-nums">{formatCurrency(Number(invoice.total))}</span>
                            </div>
                        </div>

                        {invoice.notes && (
                            <div>
                                <span className="text-sm text-muted-foreground">Notas:</span>
                                <p className="text-sm mt-1 whitespace-pre-wrap">{invoice.notes}</p>
                            </div>
                        )}
                    </div>

                    <DialogFooter className="gap-2">
                        <Button asChild type="button" variant="outline">
                            <a href={`/api/facturas/${invoice.id}/pdf`}>
                                <FileDown className="h-4 w-4 mr-1" />
                                Descargar PDF
                            </a>
                        </Button>
                        {invoice.status !== "CANCELADA" && (
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => setEmailOpen(true)}
                            >
                                <Mail className="h-4 w-4 mr-1" />
                                Enviar por correo
                            </Button>
                        )}
                        {invoice.status === "PENDIENTE" && (
                            <>
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={() => handleStatusChange("PAGADA")}
                                    disabled={loading}
                                >
                                    <Send className="h-4 w-4 mr-1" />
                                    Marcar Pagada
                                </Button>
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={() => handleStatusChange("VENCIDA")}
                                    disabled={loading}
                                >
                                    Marcar Vencida
                                </Button>
                            </>
                        )}
                        {invoice.status === "VENCIDA" && (
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => handleStatusChange("PAGADA")}
                                disabled={loading}
                            >
                                Marcar Pagada
                            </Button>
                        )}
                        <Button
                            type="button"
                            variant="destructive"
                            onClick={() => setConfirmDeleteOpen(true)}
                            disabled={loading}
                        >
                            <Trash2 className="h-4 w-4 mr-1" />
                            Eliminar
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <EmailComposer
                open={emailOpen}
                onOpenChange={setEmailOpen}
                endpoint={`/api/facturas/${invoice.id}/enviar`}
                title="Enviar factura"
                description="Se adjuntará el PDF de la factura al correo."
                submitLabel="Enviar factura"
                defaultSubject={`Factura ${invoice.invoiceNumber} — ${invoice.deal.title}`}
                allowEmptyFields
                onSuccess={() => {
                    onStatusChange()
                    onOpenChange(false)
                }}
            />

            <ConfirmDialog
                open={confirmDeleteOpen}
                onOpenChange={setConfirmDeleteOpen}
                title="Eliminar factura"
                description={`¿Seguro que deseas eliminar la factura ${invoice.invoiceNumber}? Esta acción no se puede deshacer.`}
                confirmLabel="Eliminar"
                loading={loading}
                onConfirm={handleDelete}
            />
        </>
    )
}
