"use client"

import { useEffect, useRef, useState, useTransition } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { EmptyState } from "@/components/ui/empty-state"
import { PaginationControls } from "@/components/ui/pagination-controls"
import { useToast } from "@/components/ui/toast"
import {
    Plus,
    Pencil,
    Trash2,
    Building2,
    User,
    Search,
    Users,
    Mail,
} from "lucide-react"
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table"
import { ClientForm } from "@/components/clientes/client-form"
import type { ClientDTO, PaginatedResult } from "@/types/crm"

export type TypeFilter = "ALL" | "PERSONA" | "EMPRESA"

interface ClientesClientProps {
    initialData: PaginatedResult<ClientDTO>
    initialSearch: string
    initialType: TypeFilter
    currentCursor: string | null
}

function buildClientsUrl(params: {
    q?: string
    type?: TypeFilter
    cursor?: string | null
}) {
    const sp = new URLSearchParams()
    if (params.q?.trim()) sp.set("q", params.q.trim())
    if (params.type && params.type !== "ALL") sp.set("type", params.type)
    if (params.cursor) sp.set("cursor", params.cursor)
    const qs = sp.toString()
    return qs ? `/clientes?${qs}` : "/clientes"
}

export function ClientesClient({
    initialData,
    initialSearch,
    initialType,
    currentCursor,
}: ClientesClientProps) {
    const router = useRouter()
    const { toast } = useToast()
    const [isPending, startTransition] = useTransition()

    const [searchTerm, setSearchTerm] = useState(initialSearch)
    const [cursorHistory, setCursorHistory] = useState<string[]>([])
    const [isFormOpen, setIsFormOpen] = useState(false)
    const [selectedClient, setSelectedClient] = useState<ClientDTO | undefined>()
    const [clientToDelete, setClientToDelete] = useState<ClientDTO | null>(null)
    const [deleteLoading, setDeleteLoading] = useState(false)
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
                    buildClientsUrl({
                        q: searchTerm,
                        type: initialType,
                    })
                )
            })
        }, 300)
        return () => clearTimeout(timer)
    }, [searchTerm, initialSearch, initialType, router])

    const handleTypeChange = (nextType: TypeFilter) => {
        setCursorHistory([])
        startTransition(() => {
            router.push(
                buildClientsUrl({
                    q: searchTerm,
                    type: nextType,
                })
            )
        })
    }

    const handleNext = () => {
        if (!initialData.nextCursor) return
        setCursorHistory((prev) => [...prev, currentCursor ?? ""])
        startTransition(() => {
            router.push(
                buildClientsUrl({
                    q: searchTerm,
                    type: initialType,
                    cursor: initialData.nextCursor,
                })
            )
        })
    }

    const handlePrev = () => {
        if (cursorHistory.length === 0) {
            if (!currentCursor) return
            startTransition(() => {
                router.push(buildClientsUrl({ q: searchTerm, type: initialType }))
            })
            return
        }
        const nextHistory = [...cursorHistory]
        const prevCursor = nextHistory.pop() ?? ""
        setCursorHistory(nextHistory)
        startTransition(() => {
            router.push(
                buildClientsUrl({
                    q: searchTerm,
                    type: initialType,
                    cursor: prevCursor || null,
                })
            )
        })
    }

    const handleFirst = () => {
        setCursorHistory([])
        startTransition(() => {
            router.push(buildClientsUrl({ q: searchTerm, type: initialType }))
        })
    }

    const handleDelete = async () => {
        if (!clientToDelete) return
        setDeleteLoading(true)
        try {
            const response = await fetch(`/api/clientes/${clientToDelete.id}`, {
                method: "DELETE",
            })
            if (response.ok) {
                setClientToDelete(null)
                toast({
                    title: "Cliente eliminado",
                    description: `${clientToDelete.name} fue eliminado correctamente.`,
                    variant: "success",
                })
                router.refresh()
            } else {
                const err = await response.json().catch(() => null)
                toast({
                    title: "No se pudo eliminar el cliente",
                    description: err?.error || "Intenta nuevamente.",
                    variant: "error",
                })
            }
        } catch (error) {
            console.error("Error deleting client:", error)
            toast({
                title: "Error de conexión",
                description: "No se pudo eliminar el cliente.",
                variant: "error",
            })
        } finally {
            setDeleteLoading(false)
        }
    }

    const handleSuccess = () => {
        toast({
            title: selectedClient ? "Cliente actualizado" : "Cliente creado",
            variant: "success",
        })
        router.refresh()
    }

    const hasFilters = Boolean(initialSearch.trim()) || initialType !== "ALL"
    const clients = initialData.items

    return (
        <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                    <h1 className="text-3xl font-bold">Clientes</h1>
                    <p className="text-sm text-muted-foreground mt-1">
                        Administra tus clientes personas y empresas
                    </p>
                </div>
                <Button
                    onClick={() => {
                        setSelectedClient(undefined)
                        setIsFormOpen(true)
                    }}
                >
                    <Plus className="mr-2 h-4 w-4" />
                    Nuevo Cliente
                </Button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="relative w-full sm:max-w-sm">
                    <label htmlFor="clients-search" className="sr-only">
                        Buscar clientes
                    </label>
                    <Search
                        aria-hidden="true"
                        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                    />
                    <Input
                        id="clients-search"
                        placeholder="Buscar por nombre, RUT/DNI, email, teléfono..."
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        className="pl-9"
                    />
                </div>
                <div className="flex gap-1" role="group" aria-label="Filtrar por tipo de cliente">
                    {(
                        [
                            { value: "ALL", label: "Todos" },
                            { value: "PERSONA", label: "Personas" },
                            { value: "EMPRESA", label: "Empresas" },
                        ] as const
                    ).map((option) => (
                        <Button
                            key={option.value}
                            type="button"
                            size="sm"
                            aria-pressed={initialType === option.value}
                            variant={initialType === option.value ? "default" : "outline"}
                            onClick={() => handleTypeChange(option.value)}
                        >
                            {option.label}
                        </Button>
                    ))}
                </div>
            </div>

            {clients.length === 0 ? (
                <EmptyState
                    icon={Users}
                    title={hasFilters ? "Sin resultados" : "Aún no tienes clientes"}
                    description={
                        hasFilters
                            ? "No encontramos clientes que coincidan con tu búsqueda o filtro."
                            : "Crea tu primer cliente para asociarlo a oportunidades, cotizaciones y facturas."
                    }
                    action={
                        hasFilters ? (
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => {
                                    setSearchTerm("")
                                    setCursorHistory([])
                                    startTransition(() => router.push("/clientes"))
                                }}
                            >
                                Limpiar filtros
                            </Button>
                        ) : (
                            <Button
                                type="button"
                                onClick={() => {
                                    setSelectedClient(undefined)
                                    setIsFormOpen(true)
                                }}
                            >
                                <Plus className="mr-2 h-4 w-4" />
                                Nuevo Cliente
                            </Button>
                        )
                    }
                />
            ) : (
                <div className={isPending ? "opacity-60 transition-opacity" : ""}>
                    <div className="rounded-md border overflow-x-auto">
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Nombre</TableHead>
                                    <TableHead>Tipo</TableHead>
                                    <TableHead>RUT / RUN / DNI</TableHead>
                                    <TableHead>Email</TableHead>
                                    <TableHead>Teléfono</TableHead>
                                    <TableHead className="w-[100px] text-right">Acciones</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {clients.map((client) => (
                                    <TableRow key={client.id}>
                                        <TableCell className="font-medium">
                                            <Link
                                                href={`/clientes/${client.id}`}
                                                className="text-foreground hover:text-primary hover:underline"
                                            >
                                                {client.name}
                                            </Link>
                                            {client.type === "EMPRESA" && client.contactName && (
                                                <div className="text-xs text-muted-foreground">
                                                    Contacto: {client.contactName}
                                                </div>
                                            )}
                                        </TableCell>
                                        <TableCell>
                                            <Badge
                                                variant={client.type === "EMPRESA" ? "secondary" : "outline"}
                                                className="gap-1"
                                            >
                                                {client.type === "EMPRESA" ? (
                                                    <Building2 aria-hidden="true" className="h-3 w-3" />
                                                ) : (
                                                    <User aria-hidden="true" className="h-3 w-3" />
                                                )}
                                                {client.type === "EMPRESA" ? "Empresa" : "Persona"}
                                            </Badge>
                                        </TableCell>
                                        <TableCell>{client.taxId || "—"}</TableCell>
                                        <TableCell>{client.email || "—"}</TableCell>
                                        <TableCell>{client.phone || "—"}</TableCell>
                                        <TableCell className="text-right">
                                            <div className="flex items-center justify-end gap-1">
                                                <Button
                                                    asChild
                                                    variant="ghost"
                                                    size="icon"
                                                    title={`Enviar correo a ${client.name}`}
                                                >
                                                    <Link
                                                        href={`/correos?cliente=${client.id}`}
                                                        aria-label={`Enviar correo a ${client.name}`}
                                                    >
                                                        <Mail className="h-4 w-4" />
                                                    </Link>
                                                </Button>
                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="icon"
                                                    aria-label={`Editar cliente ${client.name}`}
                                                    title={`Editar ${client.name}`}
                                                    onClick={() => {
                                                        setSelectedClient(client)
                                                        setIsFormOpen(true)
                                                    }}
                                                >
                                                    <Pencil className="h-4 w-4" />
                                                </Button>
                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="icon"
                                                    aria-label={`Eliminar cliente ${client.name}`}
                                                    title={`Eliminar ${client.name}`}
                                                    className="text-muted-foreground hover:text-destructive"
                                                    onClick={() => setClientToDelete(client)}
                                                >
                                                    <Trash2 className="h-4 w-4" />
                                                </Button>
                                            </div>
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </div>

                    <PaginationControls
                        total={initialData.total}
                        itemCount={clients.length}
                        hasNext={Boolean(initialData.nextCursor)}
                        hasPrev={cursorHistory.length > 0 || Boolean(currentCursor)}
                        onNext={handleNext}
                        onPrev={handlePrev}
                        onFirst={handleFirst}
                        loading={isPending}
                    />
                </div>
            )}

            <ClientForm
                open={isFormOpen}
                onOpenChange={setIsFormOpen}
                client={selectedClient}
                onSuccess={handleSuccess}
            />

            <ConfirmDialog
                open={Boolean(clientToDelete)}
                onOpenChange={(open) => {
                    if (!open) setClientToDelete(null)
                }}
                title="Eliminar cliente"
                description={`¿Seguro que deseas eliminar a "${clientToDelete?.name ?? ""}"? Los deals asociados quedarán sin cliente asignado.`}
                confirmLabel="Eliminar"
                loading={deleteLoading}
                onConfirm={handleDelete}
            />
        </div>
    )
}
