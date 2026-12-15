"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Loader2, Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { useToast } from "@/components/ui/toast"

interface AdminUserNoteFormProps {
    userId: string
}

export function AdminUserNoteForm({ userId }: AdminUserNoteFormProps) {
    const router = useRouter()
    const { toast } = useToast()
    const [body, setBody] = useState("")
    const [pending, setPending] = useState(false)

    const trimmed = body.trim()

    async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
        event.preventDefault()
        if (trimmed.length < 3) return

        setPending(true)
        try {
            const response = await fetch(`/api/admin/usuarios/${userId}/acciones`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ action: "AGREGAR_NOTA", body: trimmed }),
            })
            const data = (await response.json().catch(() => ({}))) as {
                error?: string
                message?: string
            }
            if (!response.ok) {
                throw new Error(data.error ?? "No se pudo guardar la nota")
            }

            setBody("")
            toast({
                title: "Nota agregada",
                description: data.message,
                variant: "success",
            })
            router.refresh()
        } catch (error) {
            toast({
                title: "Error",
                description:
                    error instanceof Error ? error.message : "No se pudo guardar la nota",
                variant: "error",
            })
        } finally {
            setPending(false)
        }
    }

    return (
        <form onSubmit={onSubmit} className="space-y-2">
            <Label htmlFor="admin-note">Nueva nota interna</Label>
            <Textarea
                id="admin-note"
                value={body}
                onChange={(event) => setBody(event.target.value)}
                maxLength={2000}
                placeholder="Contexto de soporte, decisión tomada o seguimiento pendiente"
            />
            <Button type="submit" size="sm" disabled={pending || trimmed.length < 3}>
                {pending ? (
                    <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
                ) : (
                    <Plus aria-hidden="true" className="h-4 w-4" />
                )}
                Agregar nota
            </Button>
        </form>
    )
}
