"use client"

import { useState, useEffect } from "react"
import { useForm, Controller, useFieldArray, useWatch } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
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
import { createQuoteSchema, CreateQuoteData } from "@/lib/validations/quote"
import { formatCurrency } from "@/lib/utils"
import { Trash2, PlusCircle } from "lucide-react"

interface DealOption {
    id: string
    title: string
}

interface QuoteFormProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    /** Deal pre-seleccionado (cuando se abre desde el contexto de un deal) */
    preselectedDealId?: string
    deals?: DealOption[]
    onSuccess: () => void
}

function QuoteFormBody({
    preselectedDealId,
    deals: initialDeals,
    onClose,
    onSuccess,
}: {
    preselectedDealId?: string
    deals?: DealOption[]
    onClose: () => void
    onSuccess: () => void
}) {
    const [loading, setLoading] = useState(false)
    const [submitError, setSubmitError] = useState<string | null>(null)
    const [fetchedDeals, setFetchedDeals] = useState<DealOption[]>([])
    const { toast } = useToast()

    const {
        register,
        handleSubmit,
        control,
        formState: { errors },
    } = useForm<CreateQuoteData>({
        resolver: zodResolver(createQuoteSchema),
        defaultValues: {
            dealId: preselectedDealId ?? "",
            items: [{ description: "", quantity: 1, unitPrice: 0, total: 0 }],
            taxRate: 16,
            validUntil: "",
            notes: "",
        },
    })

    const { fields, append, remove } = useFieldArray({ control, name: "items" })
    const watchedItems = useWatch({ control, name: "items" })
    const watchedTaxRate = useWatch({ control, name: "taxRate" })

    const subtotal =
        watchedItems?.reduce(
            (sum, item) => sum + (Number(item.quantity) || 0) * (Number(item.unitPrice) || 0),
            0
        ) ?? 0
    const taxAmount = subtotal * ((Number(watchedTaxRate) || 0) / 100)
    const total = subtotal + taxAmount

    useEffect(() => {
        if (initialDeals && initialDeals.length > 0) return
        let cancelled = false
        fetch("/api/deals?limit=100")
            .then(async (response) => {
                if (!response.ok || cancelled) return
                const data = await response.json()
                if (!cancelled) {
                    setFetchedDeals(Array.isArray(data) ? data : (data.items ?? []))
                }
            })
            .catch((error) => {
                console.error("Error fetching deals:", error)
            })
        return () => {
            cancelled = true
        }
    }, [initialDeals])

    const dealList = initialDeals && initialDeals.length > 0 ? initialDeals : fetchedDeals

    const onSubmit = async (data: CreateQuoteData) => {
        setLoading(true)
        setSubmitError(null)
        try {
            const normalizedItems = data.items.map((item) => ({
                ...item,
                total: (Number(item.quantity) || 0) * (Number(item.unitPrice) || 0),
            }))

            const response = await fetch("/api/cotizaciones", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ ...data, items: normalizedItems }),
            })

            if (response.ok) {
                toast({
                    title: "Cotización creada",
                    variant: "success",
                })
                onSuccess()
                onClose()
            } else {
                const err = await response.json().catch(() => null)
                setSubmitError(err?.error || "No se pudo crear la cotización")
            }
        } catch (error) {
            console.error("Error creating quote:", error)
            setSubmitError("Error de conexión al crear la cotización")
        } finally {
            setLoading(false)
        }
    }

    return (
        <form onSubmit={handleSubmit(onSubmit)}>
            <div className="grid gap-5 py-4">
                <div className="space-y-2">
                    <Label htmlFor="quote-dealId">Deal *</Label>
                    <Controller
                        name="dealId"
                        control={control}
                        render={({ field }) => (
                            <Select
                                value={field.value || undefined}
                                onValueChange={field.onChange}
                                disabled={!!preselectedDealId}
                            >
                                <SelectTrigger id="quote-dealId">
                                    <SelectValue placeholder="Seleccionar deal" />
                                </SelectTrigger>
                                <SelectContent>
                                    {dealList.map((deal) => (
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

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-2">
                        <Label htmlFor="validUntil">Válida hasta</Label>
                        <Input id="validUntil" type="date" {...register("validUntil")} />
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="taxRate">Impuesto (%)</Label>
                        <Input
                            id="taxRate"
                            type="number"
                            min={0}
                            max={100}
                            step={0.01}
                            {...register("taxRate", { valueAsNumber: true })}
                        />
                        {errors.taxRate && (
                            <span className="text-sm text-red-500">{errors.taxRate.message}</span>
                        )}
                    </div>
                </div>

                <div className="space-y-3">
                    <div className="flex items-center justify-between">
                        <Label>Ítems *</Label>
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() =>
                                append({ description: "", quantity: 1, unitPrice: 0, total: 0 })
                            }
                        >
                            <PlusCircle className="h-4 w-4 mr-1" />
                            Agregar ítem
                        </Button>
                    </div>

                    <div className="grid grid-cols-[1fr_72px_96px_84px_36px] gap-2 text-xs text-muted-foreground font-medium px-1">
                        <span>Descripción</span>
                        <span className="text-right">Cant.</span>
                        <span className="text-right">Precio unit.</span>
                        <span className="text-right">Total</span>
                        <span />
                    </div>

                    {fields.map((field, index) => {
                        const lineTotal =
                            (Number(watchedItems?.[index]?.quantity) || 0) *
                            (Number(watchedItems?.[index]?.unitPrice) || 0)
                        return (
                            <div
                                key={field.id}
                                className="grid grid-cols-[1fr_72px_96px_84px_36px] gap-2 items-center"
                            >
                                <Input
                                    aria-label={`Descripción del ítem ${index + 1}`}
                                    placeholder="Descripción del servicio"
                                    {...register(`items.${index}.description`)}
                                />
                                <Input
                                    aria-label={`Cantidad del ítem ${index + 1}`}
                                    type="number"
                                    min={1}
                                    step={1}
                                    className="text-right"
                                    {...register(`items.${index}.quantity`, { valueAsNumber: true })}
                                />
                                <Input
                                    aria-label={`Precio unitario del ítem ${index + 1}`}
                                    type="number"
                                    min={0}
                                    step={0.01}
                                    className="text-right"
                                    {...register(`items.${index}.unitPrice`, { valueAsNumber: true })}
                                />
                                <span className="text-right text-sm font-medium tabular-nums">
                                    {formatCurrency(lineTotal)}
                                </span>
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    aria-label={`Eliminar ítem ${index + 1}`}
                                    className="h-8 w-8 text-muted-foreground hover:text-red-500"
                                    onClick={() => remove(index)}
                                    disabled={fields.length === 1}
                                >
                                    <Trash2 className="h-4 w-4" />
                                </Button>
                            </div>
                        )
                    })}

                    {errors.items && (
                        <span className="text-sm text-red-500">
                            {typeof errors.items.message === "string"
                                ? errors.items.message
                                : "Revisa los campos de los ítems"}
                        </span>
                    )}
                </div>

                <div className="rounded-lg border bg-muted/50 p-4 space-y-1.5 text-sm">
                    <div className="flex justify-between text-muted-foreground">
                        <span>Subtotal</span>
                        <span className="tabular-nums">{formatCurrency(subtotal)}</span>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                        <span>Impuesto ({watchedTaxRate ?? 0}%)</span>
                        <span className="tabular-nums">{formatCurrency(taxAmount)}</span>
                    </div>
                    <div className="flex justify-between font-semibold text-base border-t pt-1.5">
                        <span>Total</span>
                        <span className="tabular-nums">{formatCurrency(total)}</span>
                    </div>
                </div>

                <div className="space-y-2">
                    <Label htmlFor="quote-notes">Notas internas</Label>
                    <textarea
                        id="quote-notes"
                        rows={3}
                        placeholder="Términos, condiciones, observaciones..."
                        className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 resize-none"
                        {...register("notes")}
                    />
                </div>

                {submitError && (
                    <p role="alert" className="text-sm text-red-600">
                        {submitError}
                    </p>
                )}
            </div>

            <DialogFooter>
                <Button type="button" variant="outline" onClick={onClose}>
                    Cancelar
                </Button>
                <Button type="submit" disabled={loading}>
                    {loading ? "Creando..." : "Crear Cotización"}
                </Button>
            </DialogFooter>
        </form>
    )
}

export function QuoteForm({
    open,
    onOpenChange,
    preselectedDealId,
    deals,
    onSuccess,
}: QuoteFormProps) {
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>Nueva Cotización</DialogTitle>
                    <DialogDescription>
                        Agrega los servicios o productos a cotizar
                    </DialogDescription>
                </DialogHeader>
                {open && (
                    <QuoteFormBody
                        key={preselectedDealId ?? "new-quote"}
                        preselectedDealId={preselectedDealId}
                        deals={deals}
                        onClose={() => onOpenChange(false)}
                        onSuccess={onSuccess}
                    />
                )}
            </DialogContent>
        </Dialog>
    )
}
