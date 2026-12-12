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
import { interactionSchema, InteractionFormData } from "@/lib/validations/interaction"

const INTERACTION_TYPES = [
    { value: "EMAIL", label: "Email" },
    { value: "LLAMADA", label: "Llamada" },
    { value: "REUNION", label: "Reunión" },
    { value: "NOTA", label: "Nota" },
    { value: "WHATSAPP", label: "WhatsApp" },
]

interface ClientOption {
    id: string
    name: string
    type: "PERSONA" | "EMPRESA"
}

interface DealOption {
    id: string
    title: string
}

interface InteractionFormProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    preselectedClientId?: string
    preselectedDealId?: string
    clients?: ClientOption[]
    deals?: DealOption[]
    onSuccess: () => void
}

export function InteractionForm({
    open,
    onOpenChange,
    preselectedClientId,
    preselectedDealId,
    clients: initialClients,
    deals: initialDeals,
    onSuccess,
}: InteractionFormProps) {
    const [loading, setLoading] = useState(false)
    const [submitError, setSubmitError] = useState<string | null>(null)
    const [clients, setClients] = useState<ClientOption[]>(initialClients ?? [])
    const [deals, setDeals] = useState<DealOption[]>(initialDeals ?? [])
    const { toast } = useToast()

    const {
        register,
        handleSubmit,
        control,
        reset,
        formState: { errors },
    } = useForm<InteractionFormData>({
        resolver: zodResolver(interactionSchema),
        defaultValues: {
            type: "NOTA",
            subject: "",
            notes: "",
            clientId: preselectedClientId || "none",
            dealId: preselectedDealId || "none",
            interactionDate: "",
        },
    })

    const fetchData = useCallback(async () => {
        try {
            const requests: Promise<void>[] = []
            if (!initialClients) {
                requests.push(
                    fetch("/api/clientes?limit=100").then(async (res) => {
                        if (res.ok) {
                            const data = await res.json()
                            setClients(Array.isArray(data) ? data : (data.items ?? []))
                        }
                    })
                )
            } else {
                setClients(initialClients)
            }

            if (!initialDeals) {
                requests.push(
                    fetch("/api/deals?limit=100").then(async (res) => {
                        if (res.ok) {
                            const data = await res.json()
                            setDeals(Array.isArray(data) ? data : (data.items ?? []))
                        }
                    })
                )
            } else {
                setDeals(initialDeals)
            }

            await Promise.all(requests)
        } catch (error) {
            console.error("Error fetching interaction form options:", error)
        }
    }, [initialClients, initialDeals])

    const handleOpenChange = (nextOpen: boolean) => {
        if (nextOpen) {
            setSubmitError(null)
            fetchData()
            reset({
                type: "NOTA",
                subject: "",
                notes: "",
                clientId: preselectedClientId || "none",
                dealId: preselectedDealId || "none",
                interactionDate: "",
            })
        }
        onOpenChange(nextOpen)
    }

    const onSubmit = async (data: InteractionFormData) => {
        setLoading(true)
        setSubmitError(null)
        try {
            const response = await fetch("/api/interacciones", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    type: data.type,
                    subject: data.subject || null,
                    notes: data.notes || null,
                    clientId:
                        data.clientId === "none" || data.clientId === ""
                            ? null
                            : data.clientId,
                    dealId:
                        data.dealId === "none" || data.dealId === "" ? null : data.dealId,
                    interactionDate: data.interactionDate || undefined,
                }),
            })

            if (response.ok) {
                toast({
                    title: "Interacción registrada",
                    variant: "success",
                })
                onSuccess()
                onOpenChange(false)
            } else {
                const err = await response.json().catch(() => null)
                setSubmitError(err?.error || "No se pudo guardar la interacción")
            }
        } catch (error) {
            console.error("Error saving interaction:", error)
            setSubmitError("Error de conexión al guardar la interacción")
        } finally {
            setLoading(false)
        }
    }

    return (
        <Dialog open={open} onOpenChange={handleOpenChange}>
            <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>Registrar Interacción</DialogTitle>
                    <DialogDescription>
                        Registra una nueva interacción con el cliente o seguimiento
                    </DialogDescription>
                </DialogHeader>
                <form onSubmit={handleSubmit(onSubmit)}>
                    <div className="grid gap-4 py-4">
                        <div className="space-y-2">
                            <Label htmlFor="interaction-type">Tipo *</Label>
                            <Controller
                                name="type"
                                control={control}
                                render={({ field }) => (
                                    <Select value={field.value} onValueChange={field.onChange}>
                                        <SelectTrigger id="interaction-type">
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            {INTERACTION_TYPES.map((type) => (
                                                <SelectItem key={type.value} value={type.value}>
                                                    {type.label}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                )}
                            />
                        </div>

                        <div className="space-y-2">
                            <Label htmlFor="interaction-subject">Asunto</Label>
                            <Input id="interaction-subject" {...register("subject")} />
                            {errors.subject && (
                                <span className="text-sm text-red-500">{errors.subject.message}</span>
                            )}
                        </div>

                        <div className="space-y-2">
                            <Label htmlFor="interaction-notes">Notas</Label>
                            <Textarea id="interaction-notes" rows={3} {...register("notes")} />
                            {errors.notes && (
                                <span className="text-sm text-red-500">{errors.notes.message}</span>
                            )}
                        </div>

                        <div className="space-y-2">
                            <Label htmlFor="interactionDate">Fecha</Label>
                            <Input
                                id="interactionDate"
                                type="datetime-local"
                                {...register("interactionDate")}
                            />
                            {errors.interactionDate && (
                                <span className="text-sm text-red-500">
                                    {errors.interactionDate.message}
                                </span>
                            )}
                        </div>

                        <div className="space-y-2">
                            <Label htmlFor="interaction-clientId">Cliente</Label>
                            <Controller
                                name="clientId"
                                control={control}
                                render={({ field }) => (
                                    <Select
                                        value={field.value ?? "none"}
                                        onValueChange={field.onChange}
                                        disabled={!!preselectedClientId}
                                    >
                                        <SelectTrigger id="interaction-clientId">
                                            <SelectValue placeholder="Seleccionar cliente" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="none">Sin cliente</SelectItem>
                                            {clients.map((c) => (
                                                <SelectItem key={c.id} value={c.id}>
                                                    {c.name} ({c.type === "EMPRESA" ? "Empresa" : "Persona"})
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                )}
                            />
                        </div>

                        <div className="space-y-2">
                            <Label htmlFor="interaction-dealId">Deal</Label>
                            <Controller
                                name="dealId"
                                control={control}
                                render={({ field }) => (
                                    <Select
                                        value={field.value ?? "none"}
                                        onValueChange={field.onChange}
                                        disabled={!!preselectedDealId}
                                    >
                                        <SelectTrigger id="interaction-dealId">
                                            <SelectValue placeholder="Seleccionar deal" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="none">Sin deal</SelectItem>
                                            {deals.map((d) => (
                                                <SelectItem key={d.id} value={d.id}>
                                                    {d.title}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                )}
                            />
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
