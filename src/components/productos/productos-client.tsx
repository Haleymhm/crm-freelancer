"use client"

import { useEffect, useRef, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { EmptyState } from "@/components/ui/empty-state"
import { PaginationControls } from "@/components/ui/pagination-controls"
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table"
import { ProductForm } from "@/components/productos/product-form"
import { useToast } from "@/components/ui/toast"
import { Archive, ArchiveRestore, Package, Pencil, Plus, Search } from "lucide-react"
import { formatCurrency } from "@/lib/utils"
import type { PaginatedResult, ProductDTO } from "@/types/crm"

export type ProductStatusFilter = "ALL" | "ACTIVE" | "ARCHIVED"

interface ProductosClientProps {
    initialData: PaginatedResult<ProductDTO>
    initialSearch: string
    initialStatus: ProductStatusFilter
    currentCursor: string | null
}

function buildProductsUrl(params: {
    q?: string
    status?: ProductStatusFilter
    cursor?: string | null
}) {
    const searchParams = new URLSearchParams()
    if (params.q?.trim()) searchParams.set("q", params.q.trim())
    if (params.status) searchParams.set("status", params.status)
    if (params.cursor) searchParams.set("cursor", params.cursor)
    const query = searchParams.toString()
    return query ? `/productos?${query}` : "/productos"
}

export function ProductosClient({
    initialData,
    initialSearch,
    initialStatus,
    currentCursor,
}: ProductosClientProps) {
    const router = useRouter()
    const { toast } = useToast()
    const [isPending, startTransition] = useTransition()
    const [searchTerm, setSearchTerm] = useState(initialSearch)
    const [cursorHistory, setCursorHistory] = useState<string[]>([])
    const [isFormOpen, setIsFormOpen] = useState(false)
    const [selectedProduct, setSelectedProduct] = useState<ProductDTO | undefined>()
    const [productToArchive, setProductToArchive] = useState<ProductDTO | null>(null)
    const [archiveLoading, setArchiveLoading] = useState(false)
    const [reactivatingId, setReactivatingId] = useState<string | null>(null)
    const isFirstMount = useRef(true)

    useEffect(() => {
        if (isFirstMount.current) {
            isFirstMount.current = false
            return
        }

        const timer = setTimeout(() => {
            if (searchTerm.trim() === initialSearch.trim()) return
            setCursorHistory([])
            startTransition(() => {
                router.push(
                    buildProductsUrl({
                        q: searchTerm,
                        status: initialStatus,
                    })
                )
            })
        }, 300)

        return () => clearTimeout(timer)
    }, [searchTerm, initialSearch, initialStatus, router])

    const handleStatusChange = (nextStatus: ProductStatusFilter) => {
        setCursorHistory([])
        startTransition(() => {
            router.push(
                buildProductsUrl({
                    q: searchTerm,
                    status: nextStatus,
                })
            )
        })
    }

    const handleNext = () => {
        if (!initialData.nextCursor) return
        setCursorHistory((previous) => [...previous, currentCursor ?? ""])
        startTransition(() => {
            router.push(
                buildProductsUrl({
                    q: searchTerm,
                    status: initialStatus,
                    cursor: initialData.nextCursor,
                })
            )
        })
    }

    const handlePrev = () => {
        if (cursorHistory.length === 0) {
            if (!currentCursor) return
            startTransition(() => {
                router.push(
                    buildProductsUrl({ q: searchTerm, status: initialStatus })
                )
            })
            return
        }

        const nextHistory = [...cursorHistory]
        const previousCursor = nextHistory.pop() ?? ""
        setCursorHistory(nextHistory)
        startTransition(() => {
            router.push(
                buildProductsUrl({
                    q: searchTerm,
                    status: initialStatus,
                    cursor: previousCursor || null,
                })
            )
        })
    }

    const handleFirst = () => {
        setCursorHistory([])
        startTransition(() => {
            router.push(buildProductsUrl({ q: searchTerm, status: initialStatus }))
        })
    }

    const handleArchive = async () => {
        if (!productToArchive) return
        setArchiveLoading(true)

        try {
            const response = await fetch(`/api/productos/${productToArchive.id}`, {
                method: "DELETE",
            })
            if (!response.ok) {
                const error = await response.json().catch(() => null)
                toast({
                    title: "No se pudo archivar el producto",
                    description: error?.error || "Intenta nuevamente.",
                    variant: "error",
                })
                return
            }

            toast({
                title: "Producto archivado",
                description: `${productToArchive.name} ya no aparece en los selectores.`,
                variant: "success",
            })
            setProductToArchive(null)
            router.refresh()
        } catch (error) {
            console.error("Error archiving product:", error)
            toast({
                title: "Error de conexión",
                description: "No se pudo archivar el producto.",
                variant: "error",
            })
        } finally {
            setArchiveLoading(false)
        }
    }

    const handleReactivate = async (product: ProductDTO) => {
        setReactivatingId(product.id)
        try {
            const response = await fetch(`/api/productos/${product.id}`, {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ active: true }),
            })
            if (!response.ok) {
                const error = await response.json().catch(() => null)
                toast({
                    title: "No se pudo reactivar el producto",
                    description: error?.error || "Intenta nuevamente.",
                    variant: "error",
                })
                return
            }

            toast({
                title: "Producto reactivado",
                description: `${product.name} vuelve a estar disponible.`,
                variant: "success",
            })
            router.refresh()
        } catch (error) {
            console.error("Error reactivating product:", error)
            toast({
                title: "Error de conexión",
                description: "No se pudo reactivar el producto.",
                variant: "error",
            })
        } finally {
            setReactivatingId(null)
        }
    }

    const handleSuccess = () => {
        toast({
            title: selectedProduct ? "Producto actualizado" : "Producto creado",
            variant: "success",
        })
        router.refresh()
    }

    const products = initialData.items
    const hasFilters = Boolean(initialSearch.trim()) || initialStatus !== "ALL"

    return (
        <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                    <h1 className="text-3xl font-bold">Productos</h1>
                    <p className="mt-1 text-sm text-muted-foreground">
                        Catálogo de productos y servicios, sin control de stock
                    </p>
                </div>
                <Button
                    onClick={() => {
                        setSelectedProduct(undefined)
                        setIsFormOpen(true)
                    }}
                >
                    <Plus className="mr-2 h-4 w-4" />
                    Nuevo Producto
                </Button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="relative w-full sm:max-w-sm">
                    <label htmlFor="products-search" className="sr-only">
                        Buscar productos
                    </label>
                    <Search
                        aria-hidden="true"
                        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                    />
                    <Input
                        id="products-search"
                        placeholder="Buscar por código, nombre o descripción..."
                        value={searchTerm}
                        onChange={(event) => setSearchTerm(event.target.value)}
                        className="pl-9"
                    />
                </div>

                <div
                    className="flex gap-1"
                    role="group"
                    aria-label="Filtrar productos por estado"
                >
                    {(
                        [
                            { value: "ACTIVE", label: "Activos" },
                            { value: "ARCHIVED", label: "Archivados" },
                            { value: "ALL", label: "Todos" },
                        ] as const
                    ).map((option) => (
                        <Button
                            key={option.value}
                            type="button"
                            size="sm"
                            aria-pressed={initialStatus === option.value}
                            variant={initialStatus === option.value ? "default" : "outline"}
                            onClick={() => handleStatusChange(option.value)}
                        >
                            {option.label}
                        </Button>
                    ))}
                </div>
            </div>

            {products.length === 0 ? (
                <EmptyState
                    icon={Package}
                    title={hasFilters ? "Sin resultados" : "Aún no tienes productos"}
                    description={
                        hasFilters
                            ? "No encontramos productos que coincidan con la búsqueda o el filtro."
                            : "Crea tu primer producto o servicio para reutilizarlo en tus cotizaciones."
                    }
                    action={
                        hasFilters ? (
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => {
                                    setSearchTerm("")
                                    setCursorHistory([])
                                    startTransition(() => router.push("/productos"))
                                }}
                            >
                                Limpiar filtros
                            </Button>
                        ) : (
                            <Button
                                type="button"
                                onClick={() => {
                                    setSelectedProduct(undefined)
                                    setIsFormOpen(true)
                                }}
                            >
                                <Plus className="mr-2 h-4 w-4" />
                                Crear primer producto
                            </Button>
                        )
                    }
                />
            ) : (
                <div className={isPending ? "opacity-60 transition-opacity" : ""}>
                    <div className="overflow-x-auto rounded-md border">
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Código</TableHead>
                                    <TableHead>Producto</TableHead>
                                    <TableHead className="text-right">Precio neto</TableHead>
                                    <TableHead className="text-right">Precio con IVA</TableHead>
                                    <TableHead className="text-right">IVA ref.</TableHead>
                                    <TableHead>Estado</TableHead>
                                    <TableHead className="w-[100px] text-right">Acciones</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {products.map((product) => (
                                    <TableRow key={product.id}>
                                        <TableCell className="font-mono text-xs font-medium">
                                            {product.code}
                                        </TableCell>
                                        <TableCell className="min-w-[220px]">
                                            <div className="font-medium">{product.name}</div>
                                            {product.description && (
                                                <div className="max-w-md truncate text-xs text-muted-foreground">
                                                    {product.description}
                                                </div>
                                            )}
                                        </TableCell>
                                        <TableCell className="text-right tabular-nums">
                                            {formatCurrency(product.unitPrice)}
                                        </TableCell>
                                        <TableCell className="text-right tabular-nums">
                                            {formatCurrency(product.grossPrice)}
                                        </TableCell>
                                        <TableCell className="text-right tabular-nums">
                                            {product.taxRate}%
                                        </TableCell>
                                        <TableCell>
                                            <Badge
                                                variant={product.active ? "default" : "secondary"}
                                            >
                                                {product.active ? "Activo" : "Archivado"}
                                            </Badge>
                                        </TableCell>
                                        <TableCell className="text-right">
                                            <div className="flex items-center justify-end gap-1">
                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="icon"
                                                    aria-label={`Editar producto ${product.name}`}
                                                    title={`Editar ${product.name}`}
                                                    onClick={() => {
                                                        setSelectedProduct(product)
                                                        setIsFormOpen(true)
                                                    }}
                                                >
                                                    <Pencil className="h-4 w-4" />
                                                </Button>
                                                {product.active ? (
                                                    <Button
                                                        type="button"
                                                        variant="ghost"
                                                        size="icon"
                                                        aria-label={`Archivar producto ${product.name}`}
                                                        title={`Archivar ${product.name}`}
                                                        className="text-muted-foreground hover:text-destructive"
                                                        onClick={() => setProductToArchive(product)}
                                                    >
                                                        <Archive className="h-4 w-4" />
                                                    </Button>
                                                ) : (
                                                    <Button
                                                        type="button"
                                                        variant="ghost"
                                                        size="icon"
                                                        aria-label={`Reactivar producto ${product.name}`}
                                                        title={`Reactivar ${product.name}`}
                                                        disabled={reactivatingId === product.id}
                                                        onClick={() => handleReactivate(product)}
                                                    >
                                                        <ArchiveRestore className="h-4 w-4" />
                                                    </Button>
                                                )}
                                            </div>
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </div>

                    <PaginationControls
                        total={initialData.total}
                        itemCount={products.length}
                        hasNext={Boolean(initialData.nextCursor)}
                        hasPrev={cursorHistory.length > 0 || Boolean(currentCursor)}
                        onNext={handleNext}
                        onPrev={handlePrev}
                        onFirst={handleFirst}
                        loading={isPending}
                    />
                </div>
            )}

            <ProductForm
                open={isFormOpen}
                onOpenChange={setIsFormOpen}
                product={selectedProduct}
                onSuccess={handleSuccess}
            />

            <ConfirmDialog
                open={Boolean(productToArchive)}
                onOpenChange={(open) => {
                    if (!open) setProductToArchive(null)
                }}
                title="Archivar producto"
                description={`¿Seguro que deseas archivar "${productToArchive?.name ?? ""}"? Dejará de aparecer en los selectores, pero se conservará en el historial.`}
                confirmLabel="Archivar"
                loading={archiveLoading}
                onConfirm={handleArchive}
            />
        </div>
    )
}
