"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Loader2, Save } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { useToast } from "@/components/ui/toast"
import { PLAN_LIST, type Plan } from "@/lib/billing/plans"

interface AdminUserPlanFormProps {
    userId: string
    plan: Plan
}

export function AdminUserPlanForm({ userId, plan }: AdminUserPlanFormProps) {
    const router = useRouter()
    const { toast } = useToast()
    const [selected, setSelected] = useState<Plan>(plan)
    const [pending, setPending] = useState(false)

    async function handleSubmit(event: React.FormEvent) {
        event.preventDefault()
        setPending(true)
        try {
            const response = await fetch(`/api/admin/usuarios/${userId}/acciones`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ action: "CAMBIAR_PLAN", plan: selected }),
            })
            const data = (await response.json().catch(() => ({}))) as {
                message?: string
                error?: string
            }
            if (!response.ok) {
                throw new Error(data.error ?? "No se pudo cambiar el plan.")
            }
            toast({
                title: "Plan actualizado",
                description: data.message ?? "El plan se guardó correctamente.",
                variant: "success",
            })
            router.refresh()
        } catch (error) {
            toast({
                title: "Error",
                description:
                    error instanceof Error
                        ? error.message
                        : "No se pudo cambiar el plan.",
                variant: "error",
            })
        } finally {
            setPending(false)
        }
    }

    return (
        <form onSubmit={handleSubmit} className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="w-full space-y-2 sm:max-w-xs">
                <Label htmlFor="admin-plan">Plan del workspace</Label>
                <select
                    id="admin-plan"
                    value={selected}
                    onChange={(event) => setSelected(event.target.value as Plan)}
                    disabled={pending}
                    className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
                >
                    {PLAN_LIST.map((item) => (
                        <option key={item.id} value={item.id}>
                            {item.name}
                        </option>
                    ))}
                </select>
                <p className="text-xs text-muted-foreground">
                    La asignación manual deja el plan activo, sin trial, y queda auditada.
                </p>
            </div>
            <Button type="submit" disabled={pending}>
                {pending ? (
                    <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
                ) : (
                    <Save aria-hidden="true" className="h-4 w-4" />
                )}
                Guardar plan
            </Button>
        </form>
    )
}
