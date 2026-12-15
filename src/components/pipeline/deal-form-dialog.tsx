"use client"

import { useState } from "react"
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
import { DEAL_STAGES } from "@/lib/stages"
import type { ClientOptionDTO } from "@/types/crm"
import type { DealStage } from "@prisma/client"
import { roundMoney } from "@/lib/money"

export interface DealEditable {
    id: string
    title: string
    description: string | null
    value: number
    stage: DealStage
    clientId: string | null
    expectedCloseDate: string | null
}

interface DealFormDialogProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    deal?: DealEditable | null
    clients: ClientOptionDTO[]
    defaultStage?: DealStage
    onSuccess: () => void
}

function toDateInputValue(iso: string | null | undefined): string {
    if (!iso) return ""
    return iso.slice(0, 10)
}

function DealFormContent({
    deal,
    clients,
    defaultStage,
    onClose,
    onSuccess,
}: {
    deal?: DealEditable | null
    clients: ClientOptionDTO[]
    defaultStage: DealStage
    onClose: () => void
    onSuccess: () => void
}) {
    const { toast } = useToast()
    const [loading, setLoading] = useState(false)
    const [submitError, setSubmitError] = useState<string | null>(null)
    const [formData, setFormData] = useState(() =>
        deal
            ? {
                  title: deal.title,
                  description: deal.description ?? "",
                  value: roundMoney(deal.value).toString(),
                  stage: deal.stage,
                  clientId: deal.clientId ?? "",
                  expectedCloseDate: toDateInputValue(deal.expectedCloseDate),
              }
            : {
                  title: "",
                  description: "",
                  value: "",
                  stage: defaultStage,
                  clientId: "",
                  expectedCloseDate: "",
              }
    )

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        setLoading(true)
        setSubmitError(null)

        try {
            const url = deal ? `/api/deals/${deal.id}` : "/api/deals"
            const method = deal ? "PATCH" : "POST"

            const response = await fetch(url, {
                method,
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    title: formData.title,
                    description: formData.description || null,
                    value: formData.value ? roundMoney(parseFloat(formData.value)) : 0,
                    stage: formData.stage,
                    clientId: formData.clientId || null,
                    expectedCloseDate: formData.expectedCloseDate || null,
                }),
            })

            if (response.ok) {
                toast({
                    title: deal ? "Oportunidad actualizada" : "Oportunidad creada",
                    variant: "success",
                })
                onClose()
                onSuccess()
            } else {
                const err = await response.json().catch(() => null)
                setSubmitError(err?.error || "No se pudo guardar la oportunidad")
            }
        } catch (error) {
            console.error("Error saving deal:", error)
            setSubmitError("Error de conexión al guardar la oportunidad")
        } finally {
            setLoading(false)
        }
    }

    return (
        <form onSubmit={handleSubmit}>
            <div className="grid gap-4 py-4">
                <div className="space-y-2">
                    <Label htmlFor="deal-title">Título *</Label>
                    <Input
                        id="deal-title"
                        value={formData.title}
                        onChange={(e) =>
                            setFormData((prev) => ({ ...prev, title: e.target.value }))
                        }
                        required
                    />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-2">
                        <Label htmlFor="deal-value">Valor *</Label>
                        <Input
                            id="deal-value"
                            type="number"
                            min={0}
                            step="1"
                            value={formData.value}
                            onChange={(e) =>
                                setFormData((prev) => ({ ...prev, value: e.target.value }))
                            }
                            required
                        />
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="deal-expectedCloseDate">Cierre estimado</Label>
                        <Input
                            id="deal-expectedCloseDate"
                            type="date"
                            value={formData.expectedCloseDate}
                            onChange={(e) =>
                                setFormData((prev) => ({
                                    ...prev,
                                    expectedCloseDate: e.target.value,
                                }))
                            }
                        />
                    </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-2">
                        <Label htmlFor="deal-stage">Etapa *</Label>
                        <Select
                            value={formData.stage}
                            onValueChange={(value) =>
                                setFormData((prev) => ({
                                    ...prev,
                                    stage: value as DealStage,
                                }))
                            }
                        >
                            <SelectTrigger id="deal-stage">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                {DEAL_STAGES.map((stage) => (
                                    <SelectItem key={stage.value} value={stage.value}>
                                        {stage.label}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="deal-clientId">Cliente</Label>
                        <Select
                            value={formData.clientId || "none"}
                            onValueChange={(value) =>
                                setFormData((prev) => ({
                                    ...prev,
                                    clientId: value === "none" ? "" : value,
                                }))
                            }
                        >
                            <SelectTrigger id="deal-clientId">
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
                    </div>
                </div>

                <div className="space-y-2">
                    <Label htmlFor="deal-description">Descripción</Label>
                    <Textarea
                        id="deal-description"
                        rows={3}
                        placeholder="Alcance, requerimientos, contexto de la oportunidad..."
                        value={formData.description}
                        onChange={(e) =>
                            setFormData((prev) => ({
                                ...prev,
                                description: e.target.value,
                            }))
                        }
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
                    {loading
                        ? "Guardando..."
                        : deal
                          ? "Guardar Cambios"
                          : "Crear Oportunidad"}
                </Button>
            </DialogFooter>
        </form>
    )
}

export function DealFormDialog({
    open,
    onOpenChange,
    deal,
    clients,
    defaultStage = "PROSPECTO",
    onSuccess,
}: DealFormDialogProps) {
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>
                        {deal ? "Editar Oportunidad" : "Nueva Oportunidad"}
                    </DialogTitle>
                    <DialogDescription>
                        {deal
                            ? "Modifica los detalles de la oportunidad"
                            : "Crea una nueva oportunidad de negocio"}
                    </DialogDescription>
                </DialogHeader>
                {open && (
                    <DealFormContent
                        key={deal?.id ?? "new"}
                        deal={deal}
                        clients={clients}
                        defaultStage={defaultStage}
                        onClose={() => onOpenChange(false)}
                        onSuccess={onSuccess}
                    />
                )}
            </DialogContent>
        </Dialog>
    )
}
