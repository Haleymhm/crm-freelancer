"use client"

import { useState, useEffect } from "react"
import { useForm, useFieldArray, Controller, useWatch } from "react-hook-form"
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
import { LimitReachedAlert } from "@/components/billing/limit-reached-alert"
import { parseLimitReached } from "@/lib/billing/limit-reached"
import type { LimitReachedPayload } from "@/lib/billing/entitlements"
import { createInvoiceSchema, CreateInvoiceData } from "@/lib/validations/invoice"
import { formatCurrency } from "@/lib/utils"
import { calculateLineTotal, roundMoney } from "@/lib/money"
import { Trash2, PlusCircle } from "lucide-react"

interface DealOption {
    id: string
    title: string
}

interface QuoteItem {
    description: string
    quantity: number | string
    unitPrice: number | string
    total?: number | string
}

interface Quote {
    id: string
    quoteNumber: string
    items: QuoteItem[]
    subtotal: number | string
    tax: number | string
    taxRate: number | string
    total: number | string
}

interface InvoiceFormProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    preselectedDealId?: string
    deals?: DealOption[]
    onSuccess: () => void
}

function InvoiceFormBody({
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
    const [limitReached, setLimitReached] = useState<LimitReachedPayload | null>(null)
    const [fetchedDeals, setFetchedDeals] = useState<DealOption[]>([])
    const [quotes, setQuotes] = useState<Quote[]>([])
    const { toast } = useToast()

    const {
        register,
        handleSubmit,
        control,
        setValue,
        formState: { errors },
    } = useForm<CreateInvoiceData>({
        resolver: zodResolver(createInvoiceSchema),
        defaultValues: {
            dealId: preselectedDealId ?? "",
            quoteId: "",
            items: [{ description: "", quantity: 1, unitPrice: 0, total: 0 }],
            taxRate: 19,
            dueDate: "",
            notes: "",
            status: "PENDIENTE",
        },
    })

    const { fields, append, remove } = useFieldArray({ control, name: "items" })
    const watchedItems = useWatch({ control, name: "items" })
    const watchedTaxRate = useWatch({ control, name: "taxRate" })
    const watchedDealId = useWatch({ control, name: "dealId" })

    const subtotal =
        watchedItems?.reduce(
            (sum, item) =>
                sum + calculateLineTotal(Number(item.quantity), Number(item.unitPrice)),
            0
        ) ?? 0
    const taxAmount = roundMoney(subtotal * ((Number(watchedTaxRate) || 0) / 100))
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

    useEffect(() => {
        if (!watchedDealId) return
        let cancelled = false
        fetch(`/api/cotizaciones?dealId=${watchedDealId}&limit=100`)
            .then(async (response) => {
                if (!response.ok || cancelled) return
                const data = await response.json()
                if (!cancelled) {
                    setQuotes(Array.isArray(data) ? data : (data.items ?? []))
                }
            })
            .catch((error) => {
                console.error("Error fetching quotes:", error)
            })
        return () => {
            cancelled = true
        }
    }, [watchedDealId])

    const dealList = initialDeals && initialDeals.length > 0 ? initialDeals : fetchedDeals

    const handleQuoteSelect = (quoteId: string) => {
        setValue("quoteId", quoteId === "none" ? "" : quoteId)
        const selectedQuote = quotes.find((q) => q.id === quoteId)
        if (!selectedQuote) return

        // Copiar los ítems y la tasa de la cotización tal cual. El total de la
        // cotización ya incluye impuesto, así que no debe usarse como precio
        // unitario (eso duplicaría el impuesto al facturar).
        const quoteItems =
            Array.isArray(selectedQuote.items) && selectedQuote.items.length > 0
                ? selectedQuote.items.map((item) => ({
                      description: item.description,
                      quantity: Number(item.quantity),
                      unitPrice: roundMoney(Number(item.unitPrice)),
                      total: calculateLineTotal(Number(item.quantity), Number(item.unitPrice)),
                  }))
                : [
                      {
                          description: `Cotización ${selectedQuote.quoteNumber}`,
                          quantity: 1,
                          unitPrice: roundMoney(Number(selectedQuote.subtotal)),
                          total: roundMoney(Number(selectedQuote.subtotal)),
                      },
                  ]

        setValue("items", quoteItems)
        setValue("taxRate", Number(selectedQuote.taxRate ?? 19))
    }

    const onSubmit = async (data: CreateInvoiceData) => {
        setLoading(true)
        setSubmitError(null)
        setLimitReached(null)
        try {
            const normalizedItems = data.items.map((item) => ({
                ...item,
                total: calculateLineTotal(Number(item.quantity), Number(item.unitPrice)),
            }))

            const response = await fetch("/api/facturas", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    ...data,
                    items: normalizedItems,
                    quoteId: !data.quoteId || data.quoteId === "none" ? null : data.quoteId,
                }),
            })

            if (response.ok) {
                toast({
                    title: "Factura creada",
                    variant: "success",
                })
                onSuccess()
                onClose()
            } else {
                const err = await response.json().catch(() => null)
                const limit = parseLimitReached(err)
                if (limit) {
                    setLimitReached(limit)
                } else {
                    setSubmitError(err?.error || "No se pudo crear la factura")
                }
            }
        } catch (error) {
            console.error("Error creating invoice:", error)
            setSubmitError("Error de conexión al crear la factura")
        } finally {
            setLoading(false)
        }
    }

    return (
        <form onSubmit={handleSubmit(onSubmit)}>
            <div className="grid gap-5 py-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-2">
                        <Label htmlFor="invoice-dealId">Deal *</Label>
                        <Controller
                            name="dealId"
                            control={control}
                            render={({ field }) => (
                                <Select
                                    value={field.value || undefined}
                                    onValueChange={(val) => {
                                        field.onChange(val)
                                        setQuotes([])
                                        setValue("quoteId", "")
                                    }}
                                    disabled={!!preselectedDealId}
                                >
                                    <SelectTrigger id="invoice-dealId">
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
                    <div className="space-y-2">
                        <Label htmlFor="invoice-quoteId">Cotización (opcional)</Label>
                        <Controller
                            name="quoteId"
                            control={control}
                            render={({ field }) => (
                                <Select
                                    value={field.value || "none"}
                                    onValueChange={handleQuoteSelect}
                                >
                                    <SelectTrigger id="invoice-quoteId">
                                        <SelectValue placeholder="Sin cotización" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="none">Sin cotización</SelectItem>
                                        {quotes.map((quote) => (
                                            <SelectItem key={quote.id} value={quote.id}>
                                                {quote.quoteNumber}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            )}
                        />
                    </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-2">
                        <Label htmlFor="dueDate">Fecha de vencimiento *</Label>
                        <Input id="dueDate" type="date" {...register("dueDate")} />
                        {errors.dueDate && (
                            <span className="text-sm text-red-500">{errors.dueDate.message}</span>
                        )}
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="invoice-taxRate">Impuesto (%)</Label>
                        <Input
                            id="invoice-taxRate"
                            type="number"
                            min={0}
                            max={100}
                            step={0.01}
                            {...register("taxRate", { valueAsNumber: true })}
                        />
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
                        const lineTotal = calculateLineTotal(
                            Number(watchedItems?.[index]?.quantity),
                            Number(watchedItems?.[index]?.unitPrice)
                        )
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
                                    min={1}
                                    step={1}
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
                    <Label htmlFor="invoice-notes">Notas</Label>
                    <Textarea
                        id="invoice-notes"
                        rows={3}
                        placeholder="Observaciones, condiciones de pago..."
                        {...register("notes")}
                    />
                </div>

                {limitReached ? (
                    <LimitReachedAlert payload={limitReached} />
                ) : null}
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
                    {loading ? "Creando..." : "Crear Factura"}
                </Button>
            </DialogFooter>
        </form>
    )
}

export function InvoiceForm({
    open,
    onOpenChange,
    preselectedDealId,
    deals,
    onSuccess,
}: InvoiceFormProps) {
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>Nueva Factura</DialogTitle>
                    <DialogDescription>
                        Genera una factura desde un deal o cotización
                    </DialogDescription>
                </DialogHeader>
                {open && (
                    <InvoiceFormBody
                        key={preselectedDealId ?? "new-invoice"}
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
