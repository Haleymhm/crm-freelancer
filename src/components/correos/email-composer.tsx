"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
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
import { Mail, Send } from "lucide-react"

export interface EmailClientOption {
    id: string
    name: string
    email: string | null
}

export interface EmailDealOption {
    id: string
    title: string
}

interface EmailComposerProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    endpoint: string
    title?: string
    description?: string
    submitLabel?: string
    defaultTo?: string
    defaultSubject?: string
    defaultMessage?: string
    clients?: EmailClientOption[]
    deals?: EmailDealOption[]
    initialClientId?: string
    showAssociation?: boolean
    allowEmptyFields?: boolean
    onSuccess?: () => void
}

export function EmailComposer({
    open,
    onOpenChange,
    endpoint,
    title = "Enviar correo",
    description,
    submitLabel = "Enviar",
    defaultTo = "",
    defaultSubject = "",
    defaultMessage = "",
    clients = [],
    deals = [],
    initialClientId,
    showAssociation = false,
    allowEmptyFields = false,
    onSuccess,
}: EmailComposerProps) {
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-lg">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2">
                        <Mail className="h-5 w-5" aria-hidden="true" />
                        {title}
                    </DialogTitle>
                    {description && <DialogDescription>{description}</DialogDescription>}
                </DialogHeader>
                {open && (
                    <EmailComposerBody
                        endpoint={endpoint}
                        submitLabel={submitLabel}
                        defaultTo={defaultTo}
                        defaultSubject={defaultSubject}
                        defaultMessage={defaultMessage}
                        clients={clients}
                        deals={deals}
                        initialClientId={initialClientId}
                        showAssociation={showAssociation}
                        allowEmptyFields={allowEmptyFields}
                        onClose={() => onOpenChange(false)}
                        onSuccess={onSuccess}
                    />
                )}
            </DialogContent>
        </Dialog>
    )
}

function EmailComposerBody({
    endpoint,
    submitLabel,
    defaultTo,
    defaultSubject,
    defaultMessage,
    clients,
    deals,
    initialClientId,
    showAssociation,
    allowEmptyFields,
    onClose,
    onSuccess,
}: {
    endpoint: string
    submitLabel: string
    defaultTo: string
    defaultSubject: string
    defaultMessage: string
    clients: EmailClientOption[]
    deals: EmailDealOption[]
    initialClientId?: string
    showAssociation: boolean
    allowEmptyFields: boolean
    onClose: () => void
    onSuccess?: () => void
}) {
    const router = useRouter()
    const { toast } = useToast()

    const initialClient = clients.find((client) => client.id === initialClientId)
    const [clientId, setClientId] = useState(initialClientId ?? "none")
    const [dealId, setDealId] = useState("none")
    const [to, setTo] = useState(initialClient?.email ?? defaultTo)
    const [subject, setSubject] = useState(defaultSubject)
    const [message, setMessage] = useState(defaultMessage)
    const [loading, setLoading] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const [limitReached, setLimitReached] = useState<LimitReachedPayload | null>(null)

    const handleClientChange = (value: string) => {
        setClientId(value)
        if (value === "none") return
        const client = clients.find((entry) => entry.id === value)
        if (client?.email) setTo(client.email)
    }

    const handleSubmit = async (event: React.FormEvent) => {
        event.preventDefault()
        setLoading(true)
        setError(null)
        setLimitReached(null)

        try {
            const payload: Record<string, unknown> = {
                to,
                subject,
                message,
            }
            if (showAssociation) {
                payload.clientId = clientId
                payload.dealId = dealId
            }

            const response = await fetch(endpoint, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload),
            })

            if (!response.ok) {
                const err = await response.json().catch(() => null)
                const limit = parseLimitReached(err)
                if (limit) {
                    setLimitReached(limit)
                } else {
                    setError(err?.error || "No se pudo enviar el correo.")
                }
                return
            }

            toast({
                title: "Correo enviado",
                description: "El destinatario recibirá el mensaje en breve.",
                variant: "success",
            })
            onSuccess?.()
            onClose()
            router.refresh()
        } catch (err) {
            console.error("Error sending email:", err)
            setError("Error de conexión al enviar el correo.")
        } finally {
            setLoading(false)
        }
    }

    return (
        <form onSubmit={handleSubmit} className="space-y-4">
            {showAssociation && (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="space-y-2">
                        <Label htmlFor="email-client">Cliente (opcional)</Label>
                        <Select value={clientId} onValueChange={handleClientChange}>
                            <SelectTrigger id="email-client">
                                <SelectValue placeholder="Sin cliente" />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="none">Sin cliente</SelectItem>
                                {clients.map((client) => (
                                    <SelectItem key={client.id} value={client.id}>
                                        {client.name}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="email-deal">Deal (opcional)</Label>
                        <Select value={dealId} onValueChange={setDealId}>
                            <SelectTrigger id="email-deal">
                                <SelectValue placeholder="Sin deal" />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="none">Sin deal</SelectItem>
                                {deals.map((deal) => (
                                    <SelectItem key={deal.id} value={deal.id}>
                                        {deal.title}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>
                </div>
            )}

            <div className="space-y-2">
                <Label htmlFor="email-to">
                    Destinatario{allowEmptyFields ? "" : " *"}
                </Label>
                <Input
                    id="email-to"
                    type="email"
                    required={!allowEmptyFields}
                    maxLength={254}
                    value={to}
                    onChange={(event) => setTo(event.target.value)}
                    placeholder={
                        allowEmptyFields
                            ? "Vacío = correo del cliente"
                            : "cliente@email.com"
                    }
                />
            </div>

            <div className="space-y-2">
                <Label htmlFor="email-subject">
                    Asunto{allowEmptyFields ? "" : " *"}
                </Label>
                <Input
                    id="email-subject"
                    required={!allowEmptyFields}
                    maxLength={200}
                    value={subject}
                    onChange={(event) => setSubject(event.target.value)}
                    placeholder="Asunto del correo"
                />
            </div>

            <div className="space-y-2">
                <Label htmlFor="email-message">
                    {showAssociation ? "Mensaje *" : "Mensaje (opcional)"}
                </Label>
                <Textarea
                    id="email-message"
                    rows={6}
                    maxLength={5000}
                    required={showAssociation}
                    value={message}
                    onChange={(event) => setMessage(event.target.value)}
                    placeholder="Escribe tu mensaje..."
                />
            </div>

            {limitReached ? (
                <LimitReachedAlert payload={limitReached} />
            ) : null}
            {error && (
                <p role="alert" className="text-sm text-red-600">
                    {error}
                </p>
            )}

            <DialogFooter>
                <Button type="button" variant="outline" onClick={onClose} disabled={loading}>
                    Cancelar
                </Button>
                <Button type="submit" disabled={loading}>
                    <Send className="mr-2 h-4 w-4" />
                    {loading ? "Enviando..." : submitLabel}
                </Button>
            </DialogFooter>
        </form>
    )
}
