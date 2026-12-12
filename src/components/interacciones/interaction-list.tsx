"use client"

import { useState } from "react"
import Link from "next/link"
import { formatDateTime } from "@/lib/utils"
import { InteractionBadge } from "@/components/interacciones/interaction-badge"
import { Separator } from "@/components/ui/separator"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { useToast } from "@/components/ui/toast"
import { Trash2 } from "lucide-react"

interface InteractionItem {
    id: string
    type: "EMAIL" | "LLAMADA" | "REUNION" | "NOTA" | "WHATSAPP"
    subject?: string | null
    notes?: string | null
    client?: { id?: string; name: string; type?: string } | null
    deal?: { id?: string; title: string } | null
    interactionDate: string
}

interface InteractionListProps {
    interactions: InteractionItem[]
    onDelete?: (id: string) => void
}

export function InteractionList({ interactions, onDelete }: InteractionListProps) {
    const [targetId, setTargetId] = useState<string | null>(null)
    const [deleting, setDeleting] = useState(false)
    const { toast } = useToast()

    if (interactions.length === 0) {
        return (
            <div className="text-center py-8 text-muted-foreground text-sm">
                No hay interacciones registradas
            </div>
        )
    }

    const handleConfirmDelete = async () => {
        if (!targetId) return
        setDeleting(true)
        try {
            const response = await fetch(`/api/interacciones/${targetId}`, {
                method: "DELETE",
            })
            if (response.ok) {
                const deletedId = targetId
                setTargetId(null)
                toast({
                    title: "Interacción eliminada",
                    variant: "success",
                })
                onDelete?.(deletedId)
            } else {
                const err = await response.json().catch(() => null)
                toast({
                    title: "No se pudo eliminar la interacción",
                    description: err?.error || "Intenta nuevamente.",
                    variant: "error",
                })
            }
        } catch (error) {
            console.error("Error deleting interaction:", error)
            toast({
                title: "Error de conexión",
                description: "No se pudo eliminar la interacción.",
                variant: "error",
            })
        } finally {
            setDeleting(false)
        }
    }

    return (
        <>
            <div className="space-y-4">
                {interactions.map((interaction, index) => (
                    <div key={interaction.id}>
                        {index > 0 && <Separator className="my-3" />}
                        <div className="flex gap-3">
                            <Avatar className="h-8 w-8 shrink-0">
                                <AvatarFallback className="text-xs bg-primary/10 text-primary">
                                    {interaction.type.charAt(0)}
                                </AvatarFallback>
                            </Avatar>
                            <div className="flex-1 min-w-0 space-y-1">
                                <div className="flex items-center gap-2 flex-wrap">
                                    <InteractionBadge type={interaction.type} />
                                    <span className="text-xs text-muted-foreground">
                                        {formatDateTime(interaction.interactionDate)}
                                    </span>
                                </div>
                                {interaction.subject && (
                                    <p className="text-sm font-medium">{interaction.subject}</p>
                                )}
                                {interaction.notes && (
                                    <p className="text-sm text-muted-foreground whitespace-pre-wrap">
                                        {interaction.notes}
                                    </p>
                                )}
                                <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
                                    {interaction.client && (
                                        <span>
                                            Cliente:{" "}
                                            {interaction.client.id ? (
                                                <Link
                                                    href={`/clientes/${interaction.client.id}`}
                                                    className="hover:underline text-foreground/80"
                                                >
                                                    {interaction.client.name}
                                                </Link>
                                            ) : (
                                                interaction.client.name
                                            )}
                                        </span>
                                    )}
                                    {interaction.deal && (
                                        <span>
                                            Deal:{" "}
                                            {interaction.deal.id ? (
                                                <Link
                                                    href={`/pipeline/${interaction.deal.id}`}
                                                    className="hover:underline text-primary"
                                                >
                                                    {interaction.deal.title}
                                                </Link>
                                            ) : (
                                                interaction.deal.title
                                            )}
                                        </span>
                                    )}
                                </div>
                            </div>
                            {onDelete && (
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    aria-label={`Eliminar interacción${interaction.subject ? `: ${interaction.subject}` : ""}`}
                                    className="h-7 w-7 shrink-0 text-muted-foreground hover:text-destructive"
                                    onClick={() => setTargetId(interaction.id)}
                                >
                                    <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                            )}
                        </div>
                    </div>
                ))}
            </div>

            <ConfirmDialog
                open={Boolean(targetId)}
                onOpenChange={(open) => {
                    if (!open) setTargetId(null)
                }}
                title="Eliminar interacción"
                description="¿Seguro que deseas eliminar esta interacción del historial?"
                confirmLabel="Eliminar"
                loading={deleting}
                onConfirm={handleConfirmDelete}
            />
        </>
    )
}
