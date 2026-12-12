"use client"

import { useState, useCallback } from "react"
import { useForm, Controller } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog"
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select"
import { useToast } from "@/components/ui/toast"
import { createReminderSchema, CreateReminderData } from "@/lib/validations/reminder"

interface DealOption {
    id: string
    title: string
}

interface ReminderFormProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    preselectedDealId?: string
    deals?: DealOption[]
    onSuccess: () => void
}

export function ReminderForm({
    open,
    onOpenChange,
    preselectedDealId,
    deals: initialDeals,
    onSuccess,
}: ReminderFormProps) {
    const [loading, setLoading] = useState(false)
    const [submitError, setSubmitError] = useState<string | null>(null)
    const [deals, setDeals] = useState<DealOption[]>(initialDeals ?? [])
    const { toast } = useToast()

    const {
        register,
        handleSubmit,
        control,
        reset,
        formState: { errors },
    } = useForm<CreateReminderData>({
        resolver: zodResolver(createReminderSchema),
        defaultValues: {
            dealId: preselectedDealId ?? "",
            message: "",
            dueDate: "",
            completed: false,
        },
    })

    const fetchDeals = useCallback(async () => {
        if (initialDeals && initialDeals.length > 0) {
            setDeals(initialDeals)
            return
        }
        try {
            const response = await fetch("/api/deals?limit=100")
            if (response.ok) {
                const data = await response.json()
                setDeals(Array.isArray(data) ? data : (data.items ?? []))
            }
        } catch (error) {
            console.error("Error fetching deals:", error)
        }
    }, [initialDeals])

    const handleOpenChange = (nextOpen: boolean) => {
        if (nextOpen) {
            setSubmitError(null)
            fetchDeals()
            reset({
                dealId: preselectedDealId ?? "",
                message: "",
                dueDate: "",
                completed: false,
            })
        }
        onOpenChange(nextOpen)
    }

    const onSubmit = async (data: CreateReminderData) => {
        setLoading(true)
        setSubmitError(null)
        try {
            const response = await fetch("/api/recordatorios", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(data),
            })

            if (response.ok) {
                toast({
                    title: "Recordatorio creado",
                    variant: "success",
                })
                onSuccess()
                onOpenChange(false)
            } else {
                const err = await response.json().catch(() => null)
                setSubmitError(err?.error || "No se pudo guardar el recordatorio")
            }
        } catch (error) {
            console.error("Error saving reminder:", error)
            setSubmitError("Error de conexión al guardar el recordatorio")
        } finally {
            setLoading(false)
        }
    }

    return (
        <Dialog open={open} onOpenChange={handleOpenChange}>
            <DialogContent className="sm:max-w-lg">
                <DialogHeader>
                    <DialogTitle>Nuevo Recordatorio</DialogTitle>
                    <DialogDescription>
                        Crea un recordatorio para hacer seguimiento a un deal
                    </DialogDescription>
                </DialogHeader>
                <form onSubmit={handleSubmit(onSubmit)}>
                    <div className="grid gap-4 py-4">
                        {!preselectedDealId && (
                            <div className="space-y-2">
                                <Label htmlFor="reminder-dealId">Deal *</Label>
                                <Controller
                                    name="dealId"
                                    control={control}
                                    render={({ field }) => (
                                        <Select
                                            value={field.value || undefined}
                                            onValueChange={field.onChange}
                                        >
                                            <SelectTrigger id="reminder-dealId">
                                                <SelectValue placeholder="Seleccionar deal" />
                                            </SelectTrigger>
                                            <SelectContent>
                                                {deals.map((deal) => (
                                                    <SelectItem key={deal.id} value={deal.id}>
                                                        {deal.title}
                                                    </SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    )}
                                />
                                {errors.dealId && (
                                    <span className="text-sm text-red-500">{errors.dealId.message}</span>
                                )}
                            </div>
                        )}

                        <div className="space-y-2">
                            <Label htmlFor="reminder-message">Mensaje *</Label>
                            <Textarea
                                id="reminder-message"
                                rows={2}
                                placeholder="¿Qué necesitas recordar?"
                                {...register("message")}
                            />
                            {errors.message && (
                                <span className="text-sm text-red-500">{errors.message.message}</span>
                            )}
                        </div>

                        <div className="space-y-2">
                            <Label htmlFor="reminder-dueDate">Fecha y hora *</Label>
                            <Input
                                id="reminder-dueDate"
                                type="datetime-local"
                                {...register("dueDate")}
                            />
                            {errors.dueDate && (
                                <span className="text-sm text-red-500">{errors.dueDate.message}</span>
                            )}
                        </div>

                        {submitError && (
                            <p role="alert" className="text-sm text-red-600">
                                {submitError}
                            </p>
                        )}
                    </div>
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                            Cancelar
                        </Button>
                        <Button type="submit" disabled={loading}>
                            {loading ? "Guardando..." : "Guardar"}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    )
}
