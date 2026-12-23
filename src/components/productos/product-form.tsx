"use client"

import { useEffect, useState } from "react"
import { Controller, useForm, useWatch } from "react-hook-form"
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
import { productSchema, type ProductFormData } from "@/lib/validations/product"
import { grossPriceFromNet, netPriceFromInput } from "@/lib/products/pricing"
import { roundMoney } from "@/lib/money"
import { formatCurrency } from "@/lib/utils"
import type { ProductDTO } from "@/types/crm"
import { LimitReachedAlert } from "@/components/billing/limit-reached-alert"
import { parseLimitReached } from "@/lib/billing/limit-reached"
import type { LimitReachedPayload } from "@/lib/billing/entitlements"

interface ProductFormProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    product?: ProductDTO
    onSuccess: () => void
}

export function ProductForm({ open, onOpenChange, product, onSuccess }: ProductFormProps) {
    const [loading, setLoading] = useState(false)
    const [submitError, setSubmitError] = useState<string | null>(null)
    const [limitReached, setLimitReached] = useState<LimitReachedPayload | null>(null)
    const [codeSuggestion, setCodeSuggestion] = useState<string | null>(null)

    const {
        register,
        handleSubmit,
        control,
        getValues,
        setValue,
        reset,
        formState: { errors },
    } = useForm<ProductFormData>({
        resolver: zodResolver(productSchema),
        defaultValues: {
            code: "",
            name: "",
            description: "",
            unitPrice: 0,
            taxRate: 19,
            priceMode: "NET",
            active: true,
        },
    })

    const priceMode = useWatch({ control, name: "priceMode" })
    const taxRate = Number(useWatch({ control, name: "taxRate" })) || 0
    const enteredPrice = Number(useWatch({ control, name: "unitPrice" })) || 0
    const netPrice = netPriceFromInput(enteredPrice, taxRate, priceMode)
    const grossPrice =
        priceMode === "NET"
            ? grossPriceFromNet(enteredPrice, taxRate)
            : roundMoney(enteredPrice)

    useEffect(() => {
        if (product) {
            reset({
                code: product.code,
                name: product.name,
                description: product.description ?? "",
                unitPrice: product.unitPrice,
                taxRate: product.taxRate,
                priceMode: "NET",
                active: product.active,
            })
            return
        }

        reset({
            code: "",
            name: "",
            description: "",
            unitPrice: 0,
            taxRate: 19,
            priceMode: "NET",
            active: true,
        })
    }, [open, product, reset])

    useEffect(() => {
        if (!open || product) return

        let cancelled = false
        fetch("/api/productos/siguiente-codigo", { cache: "no-store" })
            .then(async (response) => {
                if (!response.ok || cancelled) return
                const data = await response.json()
                if (cancelled || typeof data.code !== "string") return
                setCodeSuggestion(data.code)
                if (!getValues("code")) setValue("code", data.code)
            })
            .catch((error) => {
                console.error("Error fetching product code suggestion:", error)
            })

        return () => {
            cancelled = true
        }
    }, [getValues, open, product, setValue])

    const handlePriceModeChange = (nextMode: "NET" | "GROSS") => {
        const currentNet = netPriceFromInput(enteredPrice, taxRate, priceMode)
        const currentGross = grossPriceFromNet(currentNet, taxRate)
        const convertedPrice =
            nextMode === "GROSS" ? currentGross : currentNet

        setValue("priceMode", nextMode)
        setValue("unitPrice", roundMoney(convertedPrice), { shouldValidate: true })
    }

    const onSubmit = async (data: ProductFormData) => {
        setLoading(true)
        setSubmitError(null)
        setLimitReached(null)

        try {
            const url = product ? `/api/productos/${product.id}` : "/api/productos"
            const method = product ? "PUT" : "POST"
            const response = await fetch(url, {
                method,
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(data),
            })

            if (response.ok) {
                onSuccess()
                onOpenChange(false)
            } else {
                const error = await response.json().catch(() => null)
                const limit = parseLimitReached(error)
                if (limit) {
                    setLimitReached(limit)
                } else {
                    setSubmitError(error?.error || "No se pudo guardar el producto")
                }
            }
        } catch (error) {
            console.error("Error saving product:", error)
            setSubmitError("Error de conexión al guardar el producto")
        } finally {
            setLoading(false)
        }
    }

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>
                        {product ? "Editar Producto" : "Nuevo Producto"}
                    </DialogTitle>
                    <DialogDescription>
                        Define el producto o servicio y su precio de referencia
                    </DialogDescription>
                </DialogHeader>

                <form onSubmit={handleSubmit(onSubmit)}>
                    <div className="grid gap-4 py-4">
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <div className="space-y-2">
                                <Label htmlFor="product-code">Código</Label>
                                <Input
                                    id="product-code"
                                    placeholder={codeSuggestion ?? "PROD-001"}
                                    className="uppercase"
                                    {...register("code")}
                                />
                                {errors.code && (
                                    <span className="text-sm text-red-500">{errors.code.message}</span>
                                )}
                                {!product && (
                                    <p className="text-xs text-muted-foreground">
                                        Se sugiere automáticamente; puedes personalizarlo.
                                    </p>
                                )}
                            </div>

                            <div className="space-y-2">
                                <Label htmlFor="product-taxRate">IVA de referencia (%)</Label>
                                <Input
                                    id="product-taxRate"
                                    type="number"
                                    min={0}
                                    max={100}
                                    step={0.01}
                                    {...register("taxRate", { valueAsNumber: true })}
                                />
                                {errors.taxRate && (
                                    <span className="text-sm text-red-500">
                                        {errors.taxRate.message}
                                    </span>
                                )}
                            </div>
                        </div>

                        <div className="space-y-2">
                            <Label htmlFor="product-name">Nombre *</Label>
                            <Input
                                id="product-name"
                                placeholder="Ej: Diseño de landing page"
                                {...register("name")}
                            />
                            {errors.name && (
                                <span className="text-sm text-red-500">{errors.name.message}</span>
                            )}
                        </div>

                        <div className="space-y-2">
                            <Label htmlFor="product-description">Descripción</Label>
                            <Textarea
                                id="product-description"
                                rows={3}
                                placeholder="Detalle del producto o servicio..."
                                {...register("description")}
                            />
                            {errors.description && (
                                <span className="text-sm text-red-500">
                                    {errors.description.message}
                                </span>
                            )}
                        </div>

                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <div className="space-y-2">
                                <Label htmlFor="product-priceMode">Tipo de precio</Label>
                                <Controller
                                    name="priceMode"
                                    control={control}
                                    render={({ field }) => (
                                        <Select
                                            value={field.value}
                                            onValueChange={(value: "NET" | "GROSS") => {
                                                handlePriceModeChange(value)
                                                field.onChange(value)
                                            }}
                                        >
                                            <SelectTrigger id="product-priceMode">
                                                <SelectValue />
                                            </SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value="NET">Precio neto</SelectItem>
                                                <SelectItem value="GROSS">Precio con IVA</SelectItem>
                                            </SelectContent>
                                        </Select>
                                    )}
                                />
                            </div>

                            <div className="space-y-2">
                                <Label htmlFor="product-unitPrice">
                                    {priceMode === "NET"
                                        ? "Precio unitario neto"
                                        : "Precio unitario con IVA"}
                                </Label>
                                <Input
                                    id="product-unitPrice"
                                    type="number"
                                    min={1}
                                    step={1}
                                    {...register("unitPrice", { valueAsNumber: true })}
                                />
                                {errors.unitPrice && (
                                    <span className="text-sm text-red-500">
                                        {errors.unitPrice.message}
                                    </span>
                                )}
                            </div>
                        </div>

                        <div className="rounded-lg border bg-muted/40 p-4 text-sm">
                            <div className="flex items-center justify-between gap-4">
                                <span className="text-muted-foreground">Precio neto calculado</span>
                                <span className="font-medium tabular-nums">
                                    {formatCurrency(netPrice)}
                                </span>
                            </div>
                            <div className="mt-2 flex items-center justify-between gap-4">
                                <span className="text-muted-foreground">
                                    Precio con IVA ({taxRate}%)
                                </span>
                                <span className="font-semibold tabular-nums">
                                    {formatCurrency(grossPrice)}
                                </span>
                            </div>
                            <p className="mt-3 text-xs text-muted-foreground">
                                En el catálogo se conserva el valor neto; el precio con IVA se
                                calcula automáticamente.
                            </p>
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
                        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                            Cancelar
                        </Button>
                        <Button type="submit" disabled={loading}>
                            {loading ? "Guardando..." : "Guardar Producto"}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    )
}
