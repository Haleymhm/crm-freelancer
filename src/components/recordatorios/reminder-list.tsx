"use client"

import { useState } from "react"
import { formatDateTime } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Separator } from "@/components/ui/separator"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { useToast } from "@/components/ui/toast"
import { Bell, CheckCircle, Trash2, Clock } from "lucide-react"

interface ReminderItem {
    id: string
    message: string
    dueDate: string
    completed: boolean
    completedAt: string | null
    createdAt: string
    deal: {
        id: string
        title: string
    }
}

interface ReminderListProps {
    reminders: ReminderItem[]
    onComplete: (id: string) => void
    onDelete: (id: string) => void
}

export function ReminderList({ reminders, onComplete, onDelete }: ReminderListProps) {
    const [loadingId, setLoadingId] = useState<string | null>(null)
    const [reminderToDelete, setReminderToDelete] = useState<ReminderItem | null>(null)
    const { toast } = useToast()

    const sortedReminders = [...reminders].sort((a, b) => {
        if (a.completed === b.completed) {
            return new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime()
        }
        return a.completed ? 1 : -1
    })

    if (sortedReminders.length === 0) {
        return (
            <div className="text-center py-8 text-muted-foreground text-sm">
                No hay recordatorios pendientes
            </div>
        )
    }

    const handleToggleComplete = async (reminder: ReminderItem) => {
        setLoadingId(reminder.id)
        try {
            const response = await fetch(`/api/recordatorios/${reminder.id}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    completed: !reminder.completed,
                    completedAt: !reminder.completed ? new Date().toISOString() : undefined,
                }),
            })
            if (response.ok) {
                toast({
                    title: reminder.completed
                        ? "Recordatorio marcado como pendiente"
                        : "Recordatorio completado",
                    variant: "success",
                })
                onComplete(reminder.id)
            } else {
                const err = await response.json().catch(() => null)
                toast({
                    title: "No se pudo actualizar el recordatorio",
                    description: err?.error || "Intenta nuevamente.",
                    variant: "error",
                })
            }
        } catch (error) {
            console.error("Error updating reminder:", error)
            toast({
                title: "Error de conexión",
                description: "No se pudo actualizar el recordatorio.",
                variant: "error",
            })
        } finally {
            setLoadingId(null)
        }
    }

    const handleConfirmDelete = async () => {
        if (!reminderToDelete) return
        const id = reminderToDelete.id
        setLoadingId(id)
        try {
            const response = await fetch(`/api/recordatorios/${id}`, {
                method: "DELETE",
            })
            if (response.ok) {
                setReminderToDelete(null)
                toast({
                    title: "Recordatorio eliminado",
                    variant: "success",
                })
                onDelete(id)
            } else {
                const err = await response.json().catch(() => null)
                toast({
                    title: "No se pudo eliminar el recordatorio",
                    description: err?.error || "Intenta nuevamente.",
                    variant: "error",
                })
            }
        } catch (error) {
            console.error("Error deleting reminder:", error)
            toast({
                title: "Error de conexión",
                description: "No se pudo eliminar el recordatorio.",
                variant: "error",
            })
        } finally {
            setLoadingId(null)
        }
    }

    return (
        <>
            <div className="space-y-3">
                {sortedReminders.map((reminder, index) => {
                    const isOverdue = !reminder.completed && new Date(reminder.dueDate) < new Date()
                    return (
                        <div key={reminder.id}>
                            {index > 0 && <Separator />}
                            <div className="flex items-start gap-3 py-2">
                                <Checkbox
                                    aria-label={`Marcar como ${reminder.completed ? "pendiente" : "completado"}: ${reminder.message}`}
                                    checked={reminder.completed}
                                    onCheckedChange={() => handleToggleComplete(reminder)}
                                    disabled={loadingId === reminder.id}
                                    className="mt-1"
                                />
                                <div className="flex-1 space-y-1">
                                    <p className={`text-sm ${reminder.completed ? "line-through text-muted-foreground" : ""}`}>
                                        {reminder.message}
                                    </p>
                                    <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                                        <span className="flex items-center gap-1">
                                            <Clock aria-hidden="true" className="h-3 w-3" />
                                            {formatDateTime(reminder.dueDate)}
                                        </span>
                                        <span>Deal: {reminder.deal.title}</span>
                                        {isOverdue && (
                                            <span className="text-red-500 font-medium flex items-center gap-1">
                                                <Bell aria-hidden="true" className="h-3 w-3" />
                                                Vencido
                                            </span>
                                        )}
                                        {reminder.completed && reminder.completedAt && (
                                            <span className="text-green-600 flex items-center gap-1">
                                                <CheckCircle aria-hidden="true" className="h-3 w-3" />
                                                Completado
                                            </span>
                                        )}
                                    </div>
                                </div>
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    aria-label={`Eliminar recordatorio: ${reminder.message}`}
                                    className="h-7 w-7 text-muted-foreground hover:text-destructive"
                                    onClick={() => setReminderToDelete(reminder)}
                                    disabled={loadingId === reminder.id}
                                >
                                    <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                            </div>
                        </div>
                    )
                })}
            </div>

            <ConfirmDialog
                open={Boolean(reminderToDelete)}
                onOpenChange={(open) => {
                    if (!open) setReminderToDelete(null)
                }}
                title="Eliminar recordatorio"
                description={`¿Seguro que deseas eliminar el recordatorio "${reminderToDelete?.message ?? ""}"?`}
                confirmLabel="Eliminar"
                loading={Boolean(reminderToDelete && loadingId === reminderToDelete.id)}
                onConfirm={handleConfirmDelete}
            />
        </>
    )
}
