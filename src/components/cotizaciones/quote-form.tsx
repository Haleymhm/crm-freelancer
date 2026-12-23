"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { Controller, useFieldArray, useForm, useWatch } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Checkbox } from "@/components/ui/checkbox"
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
import { createQuoteSchema, type CreateQuoteData } from "@/lib/validations/quote"
import { formatCurrency } from "@/lib/utils"
import { calculateLineTotal, roundMoney } from "@/lib/money"
import {
    Package,
    PackagePlus,
    PlusCircle,
    Search,
    Trash2,
    TriangleAlert,
} from "lucide-react"

interface DealOption {
    id: string
    title: string
}

interface ProductOption {
    id: string
    code: string
    name: string
    description: string | null
    unitPrice: number
    taxRate: number
}

interface QuoteFormProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    /** Deal pre-seleccionado (cuando se abre desde el contexto de un deal) */
    preselectedDealId?: string
    deals?: DealOption[]
    onSuccess: () => void
}

const NO_PRODUCT = "__sin_producto__"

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
    const [limitReached, setLimitReached] = useState<LimitReachedPayload | null>(null)
    const [fetchedDeals, setFetchedDeals] = useState<DealOption[]>([])
    const [products, setProducts] = useState<ProductOption[]>([])
    const [productsLoading, setProductsLoading] = useState(true)
    const [productsError, setProductsError] = useState<string | null>(null)
    const [catalogOpen, setCatalogOpen] = useState(false)
    const [catalogSearch, setCatalogSearch] = useState("")
    const [selectedProductIds, setSelectedProductIds] = useState<string[]>([])
    const { toast } = useToast()

    const {
        register,
        handleSubmit,
        control,
        setValue,
        formState: { errors },
    } = useForm<CreateQuoteData>({
        resolver: zodResolver(createQuoteSchema),
        defaultValues: {
            dealId: preselectedDealId ?? "",
            items: [
                {
                    productId: null,
                    description: "",
                    quantity: 1,
                    unitPrice: 0,
                    total: 0,
                },
            ],
            taxRate: 19,
            validUntil: "",
            notes: "",
        },
    })

    const { fields, append, remove } = useFieldArray({ control, name: "items" })
    const watchedItems = useWatch({ control, name: "items" })
    const watchedTaxRate = useWatch({ control, name: "taxRate" })

    const subtotal =
        watchedItems?.reduce(
            (sum, item) =>
                sum + calculateLineTotal(Number(item.quantity), Number(item.unitPrice)),
            0
        ) ?? 0
    const taxAmount = roundMoney(subtotal * ((Number(watchedTaxRate) || 0) / 100))
    const total = subtotal + taxAmount

    useEffect(() => {
        let cancelled = false

        const loadDeals = initialDeals && initialDeals.length > 0
            ? Promise.resolve(null)
            : fetch("/api/deals?limit=100").then(async (response) => {
                  if (!response.ok || cancelled) return null
                  const data = await response.json()
                  return Array.isArray(data) ? data : (data.items ?? [])
              })

        const loadProducts = fetch("/api/productos?status=ACTIVE&limit=100", {
            cache: "no-store",
        }).then(async (response) => {
            if (!response.ok) {
                const error = await response.json().catch(() => null)
                throw new Error(error?.error || "No se pudo cargar el catálogo")
            }
            const data = await response.json()
            return Array.isArray(data) ? data : (data.items ?? [])
        })

        Promise.all([loadDeals, loadProducts])
            .then(([deals, productOptions]) => {
                if (cancelled) return
                if (deals) setFetchedDeals(deals)
                setProducts(productOptions)
                setProductsError(null)
            })
            .catch((error) => {
                if (cancelled) return
                console.error("Error loading quote resources:", error)
                setProductsError(
                    error instanceof Error
                        ? error.message
                        : "No se pudo cargar el catálogo de productos"
                )
            })
            .finally(() => {
                if (!cancelled) setProductsLoading(false)
            })

        return () => {
            cancelled = true
        }
    }, [initialDeals])

    const dealList = initialDeals && initialDeals.length > 0 ? initialDeals : fetchedDeals
    const productMap = new Map(products.map((product) => [product.id, product]))
    const referencedProducts = (watchedItems ?? [])
        .map((item) => (item.productId ? productMap.get(item.productId) : undefined))
        .filter((product): product is ProductOption => Boolean(product))
    const productTaxRates = [
        ...new Set(referencedProducts.map((product) => product.taxRate)),
    ]
    const globalTaxRate = Number(watchedTaxRate) || 0
    const hasMixedTaxRates = productTaxRates.length > 1
    const hasDifferentTaxRate = productTaxRates.some(
        (taxRate) => taxRate !== globalTaxRate
    )
    const showTaxWarning = referencedProducts.length > 0 &&
        (hasMixedTaxRates || hasDifferentTaxRate)

    const catalogProducts = products.filter((product) => {
        const search = catalogSearch.trim().toLowerCase()
        if (!search) return true
        return (
            product.code.toLowerCase().includes(search) ||
            product.name.toLowerCase().includes(search) ||
            (product.description?.toLowerCase().includes(search) ?? false)
        )
    })

    const handleProductChange = (index: number, value: string) => {
        if (value === NO_PRODUCT) {
            setValue(`items.${index}.productId`, null, {
                shouldDirty: true,
                shouldValidate: true,
            })
            return
        }

        const product = productMap.get(value)
        if (!product) return

        const hasAnotherProductLine = (watchedItems ?? []).some(
            (item, itemIndex) => itemIndex !== index && Boolean(item.productId)
        )

        setValue(`items.${index}.productId`, product.id, {
            shouldDirty: true,
            shouldValidate: true,
        })
        setValue(`items.${index}.description`, product.name, {
            shouldDirty: true,
            shouldValidate: true,
        })
        setValue(`items.${index}.unitPrice`, roundMoney(product.unitPrice), {
            shouldDirty: true,
            shouldValidate: true,
        })

        if (!hasAnotherProductLine) {
            setValue("taxRate", product.taxRate, {
                shouldDirty: true,
                shouldValidate: true,
            })
        }
    }

    const toggleCatalogProduct = (productId: string, checked: boolean) => {
        setSelectedProductIds((current) =>
            checked
                ? [...current, productId]
                : current.filter((id) => id !== productId)
        )
    }

    const handleAddSelectedProducts = () => {
        const selectedProducts = products.filter((product) =>
            selectedProductIds.includes(product.id)
        )
        if (selectedProducts.length === 0) return

        const hasExistingProductLine = (watchedItems ?? []).some((item) =>
            Boolean(item.productId)
        )
        if (!hasExistingProductLine && selectedProducts[0]) {
            setValue("taxRate", selectedProducts[0].taxRate, {
                shouldDirty: true,
                shouldValidate: true,
            })
        }

        append(
            selectedProducts.map((product) => ({
                productId: product.id,
                description: product.name,
                quantity: 1,
                unitPrice: roundMoney(product.unitPrice),
                total: 0,
            }))
        )
        setCatalogOpen(false)
        setCatalogSearch("")
        setSelectedProductIds([])
    }

    const onSubmit = async (data: CreateQuoteData) => {
        setLoading(true)
        setSubmitError(null)
        setLimitReached(null)
        try {
            const normalizedItems = data.items.map((item) => ({
                ...item,
                productId: item.productId || null,
                total: calculateLineTotal(Number(item.quantity), Number(item.unitPrice)),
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
                const error = await response.json().catch(() => null)
                const limit = parseLimitReached(error)
                if (limit) {
                    setLimitReached(limit)
                } else {
                    setSubmitError(error?.error || "No se pudo crear la cotización")
                }
            }
        } catch (error) {
            console.error("Error creating quote:", error)
            setSubmitError("Error de conexión al crear la cotización")
        } finally {
            setLoading(false)
        }
    }

    return (
        <>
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

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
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

                    {showTaxWarning && (
                        <div
                            role="status"
                            className="flex gap-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100"
                        >
                            <TriangleAlert
                                aria-hidden="true"
                                className="mt-0.5 h-4 w-4 shrink-0"
                            />
                            <div>
                                <p className="font-medium">
                                    Se aplicará el IVA global de la cotización
                                </p>
                                <p className="mt-0.5 text-xs opacity-90">
                                    {hasMixedTaxRates
                                        ? `Los productos seleccionados tienen IVA de referencia ${productTaxRates.join("%, ")}%. `
                                        : `El IVA de referencia del producto (${productTaxRates[0]}%) difiere del IVA global. `}
                                    Se usa el {globalTaxRate}% global en todas las líneas.
                                </p>
                            </div>
                        </div>
                    )}

                    <div className="space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <Label>Ítems *</Label>
                            <div className="flex flex-wrap gap-2">
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() => {
                                        setSelectedProductIds([])
                                        setCatalogSearch("")
                                        setCatalogOpen(true)
                                    }}
                                >
                                    <PackagePlus className="mr-1 h-4 w-4" />
                                    Agregar desde catálogo
                                </Button>
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() =>
                                        append({
                                            productId: null,
                                            description: "",
                                            quantity: 1,
                                            unitPrice: 0,
                                            total: 0,
                                        })
                                    }
                                >
                                    <PlusCircle className="h-4 w-4 mr-1" />
                                    Agregar ítem
                                </Button>
                            </div>
                        </div>

                        <div className="overflow-x-auto pb-1">
                            <div className="min-w-[820px] space-y-2">
                                <div className="grid grid-cols-[180px_minmax(220px,1fr)_72px_104px_92px_36px] gap-2 px-1 text-xs font-medium text-muted-foreground">
                                    <span>Producto</span>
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
                                    const selectedProductId = watchedItems?.[index]?.productId ?? NO_PRODUCT

                                    return (
                                        <div
                                            key={field.id}
                                            className="grid grid-cols-[180px_minmax(220px,1fr)_72px_104px_92px_36px] items-center gap-2"
                                        >
                                            <Select
                                                value={selectedProductId}
                                                onValueChange={(value) =>
                                                    handleProductChange(index, value)
                                                }
                                            >
                                                <SelectTrigger
                                                    aria-label={`Producto del ítem ${index + 1}`}
                                                >
                                                    <SelectValue placeholder="Sin producto" />
                                                </SelectTrigger>
                                                <SelectContent>
                                                    <SelectItem value={NO_PRODUCT}>
                                                        Sin producto
                                                    </SelectItem>
                                                    {products.map((product) => (
                                                        <SelectItem key={product.id} value={product.id}>
                                                            {product.code} · {product.name}
                                                        </SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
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
                                                {...register(`items.${index}.quantity`, {
                                                    valueAsNumber: true,
                                                })}
                                            />
                                            <Input
                                                aria-label={`Precio unitario del ítem ${index + 1}`}
                                                type="number"
                                                min={1}
                                                step={1}
                                                className="text-right"
                                                {...register(`items.${index}.unitPrice`, {
                                                    valueAsNumber: true,
                                                })}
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
                        </div>

                        {errors.items && (
                            <span className="text-sm text-red-500">
                                {typeof errors.items.message === "string"
                                    ? errors.items.message
                                    : "Revisa los campos de los ítems"}
                            </span>
                        )}
                    </div>

                    <div className="space-y-1.5 rounded-lg border bg-muted/50 p-4 text-sm">
                        <div className="flex justify-between text-muted-foreground">
                            <span>Subtotal</span>
                            <span className="tabular-nums">{formatCurrency(subtotal)}</span>
                        </div>
                        <div className="flex justify-between text-muted-foreground">
                            <span>Impuesto ({watchedTaxRate ?? 0}%)</span>
                            <span className="tabular-nums">{formatCurrency(taxAmount)}</span>
                        </div>
                        <div className="flex justify-between border-t pt-1.5 text-base font-semibold">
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
                            className="w-full resize-none rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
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
                        {loading ? "Creando..." : "Crear Cotización"}
                    </Button>
                </DialogFooter>
            </form>

            <Dialog open={catalogOpen} onOpenChange={setCatalogOpen}>
                <DialogContent className="sm:max-w-2xl">
                    <DialogHeader>
                        <DialogTitle>Agregar desde catálogo</DialogTitle>
                        <DialogDescription>
                            Selecciona uno o varios productos. Sus nombres y precios netos se
                            copiarán a la cotización y seguirán siendo editables.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="space-y-4">
                        <div className="relative">
                            <label htmlFor="catalog-search" className="sr-only">
                                Buscar productos del catálogo
                            </label>
                            <Search
                                aria-hidden="true"
                                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                            />
                            <Input
                                id="catalog-search"
                                placeholder="Buscar por código, nombre o descripción..."
                                value={catalogSearch}
                                onChange={(event) => setCatalogSearch(event.target.value)}
                                className="pl-9"
                            />
                        </div>

                        {productsLoading ? (
                            <div className="rounded-lg border p-8 text-center text-sm text-muted-foreground">
                                Cargando catálogo...
                            </div>
                        ) : productsError ? (
                            <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
                                {productsError}
                            </div>
                        ) : catalogProducts.length === 0 ? (
                            <div className="rounded-lg border border-dashed p-8 text-center">
                                <Package
                                    aria-hidden="true"
                                    className="mx-auto mb-3 h-8 w-8 text-muted-foreground"
                                />
                                <p className="font-medium">
                                    {products.length === 0
                                        ? "Tu catálogo está vacío"
                                        : "No hay productos que coincidan"}
                                </p>
                                <p className="mt-1 text-sm text-muted-foreground">
                                    {products.length === 0 ? (
                                        <>
                                            Crea productos en{" "}
                                            <Link
                                                href="/productos"
                                                className="font-medium text-primary underline underline-offset-4"
                                            >
                                                el catálogo
                                            </Link>{" "}
                                            para reutilizarlos.
                                        </>
                                    ) : (
                                        "Prueba con otro código o nombre."
                                    )}
                                </p>
                            </div>
                        ) : (
                            <div className="max-h-80 space-y-1 overflow-y-auto rounded-lg border p-2">
                                {catalogProducts.map((product) => {
                                    const checked = selectedProductIds.includes(product.id)
                                    return (
                                        <label
                                            key={product.id}
                                            className="flex cursor-pointer items-start gap-3 rounded-md p-3 hover:bg-muted/60"
                                        >
                                            <Checkbox
                                                checked={checked}
                                                onCheckedChange={(value) =>
                                                    toggleCatalogProduct(product.id, value === true)
                                                }
                                                aria-label={`Seleccionar ${product.name}`}
                                                className="mt-0.5"
                                            />
                                            <span className="min-w-0 flex-1">
                                                <span className="flex flex-wrap items-center justify-between gap-2">
                                                    <span className="font-medium">{product.name}</span>
                                                    <span className="font-mono text-xs text-muted-foreground">
                                                        {product.code}
                                                    </span>
                                                </span>
                                                {product.description && (
                                                    <span className="mt-1 block truncate text-xs text-muted-foreground">
                                                        {product.description}
                                                    </span>
                                                )}
                                                <span className="mt-1 block text-xs text-muted-foreground">
                                                    {formatCurrency(product.unitPrice)} neto · IVA ref. {product.taxRate}%
                                                </span>
                                            </span>
                                        </label>
                                    )
                                })}
                            </div>
                        )}
                    </div>

                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => setCatalogOpen(false)}>
                            Cancelar
                        </Button>
                        <Button
                            type="button"
                            onClick={handleAddSelectedProducts}
                            disabled={
                                selectedProductIds.length === 0 ||
                                fields.length + selectedProductIds.length > 50
                            }
                        >
                            {selectedProductIds.length > 0
                                ? `Agregar ${selectedProductIds.length} producto${selectedProductIds.length === 1 ? "" : "s"}`
                                : "Agregar productos"}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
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
            <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-4xl">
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
