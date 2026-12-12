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
import { useToast } from "@/components/ui/toast"

export interface DealToDelete {
    id: string
    title: string
    quoteCount: number
    invoiceCount: number
}

interface DealDeleteDialogProps {
    deal: DealToDelete | null
    open: boolean
    onOpenChange: (open: boolean) => void
    onDeleted: () => void
}

export function DealDeleteDialog({
    deal,
    open,
    onOpenChange,
    onDeleted,
}: DealDeleteDialogProps) {
    const [confirmed, setConfirmed] = useState(false)
    const [loading, setLoading] = useState(false)
    const { toast } = useToast()

    const handleOpenChange = (nextOpen: boolean) => {
        if (!nextOpen) setConfirmed(false)
        onOpenChange(nextOpen)
    }

    const quoteCount = deal?.quoteCount ?? 0
    const invoiceCount = deal?.invoiceCount ?? 0
    const hasDocuments = quoteCount > 0 || invoiceCount > 0

    const handleDelete = async () => {
        if (!deal) return
        setLoading(true)
        try {
            const response = await fetch(`/api/deals/${deal.id}`, {
                method: "DELETE",
            })
            if (response.ok) {
                toast({
                    title: "Oportunidad eliminada",
                    description: `"${deal.title}" fue eliminada correctamente.`,
                    variant: "success",
                })
                onOpenChange(false)
                onDeleted()
            } else {
                const err = await response.json().catch(() => null)
                toast({
                    title: "No se pudo eliminar la oportunidad",
                    description: err?.error || "Intenta nuevamente.",
                    variant: "error",
                })
            }
        } catch (error) {
            console.error("Error deleting deal:", error)
            toast({
                title: "Error de conexión",
                description: "No se pudo eliminar la oportunidad.",
                variant: "error",
            })
        } finally {
            setLoading(false)
        }
    }

    return (
        <Dialog open={open} onOpenChange={handleOpenChange}>
            <DialogContent role="alertdialog">
                <DialogHeader>
                    <DialogTitle>Eliminar oportunidad</DialogTitle>
                    <DialogDescription>
                        {hasDocuments
                            ? `Al eliminar "${deal?.title ?? ""}" también se eliminarán ${quoteCount} ${quoteCount === 1 ? "cotización" : "cotizaciones"} y ${invoiceCount} ${invoiceCount === 1 ? "factura" : "facturas"}. Esta acción no se puede deshacer.`
                            : `¿Seguro que deseas eliminar "${deal?.title ?? ""}"? Esta acción eliminará la oportunidad de forma permanente.`}
                    </DialogDescription>
                </DialogHeader>

                {hasDocuments && (
                    <label className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                        <input
                            type="checkbox"
                            checked={confirmed}
                            onChange={(event) => setConfirmed(event.target.checked)}
                            className="mt-0.5 h-4 w-4 accent-amber-600"
                        />
                        <span>
                            Entiendo que se eliminarán documentos contables asociados y que no podré recuperarlos.
                        </span>
                    </label>
                )}

                <DialogFooter>
                    <Button
                        type="button"
                        variant="outline"
                        onClick={() => onOpenChange(false)}
                        disabled={loading}
                    >
                        Cancelar
                    </Button>
                    <Button
                        type="button"
                        variant="destructive"
                        onClick={handleDelete}
                        disabled={loading || (hasDocuments && !confirmed)}
                    >
                        {loading ? "Eliminando..." : "Eliminar"}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}
