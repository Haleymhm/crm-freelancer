"use client"

import { useEffect, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { EmptyState } from "@/components/ui/empty-state"
import { useToast } from "@/components/ui/toast"
import { EmailComposer, type EmailClientOption, type EmailDealOption } from "./email-composer"
import { formatDateTime } from "@/lib/utils"
import { AlertTriangle, CheckCircle2, Mail, MailPlus, Send } from "lucide-react"
import type { InteractionDTO } from "@/types/crm"

interface CorreosClientProps {
    clients: EmailClientOption[]
    deals: EmailDealOption[]
    emails: InteractionDTO[]
    initialClientId: string | null
    emailConfigured: boolean
    canSend: boolean
}

export function CorreosClient({
    clients,
    deals,
    emails,
    initialClientId,
    emailConfigured,
    canSend,
}: CorreosClientProps) {
    const { toast } = useToast()
    const [composerOpen, setComposerOpen] = useState(false)
    const [testLoading, setTestLoading] = useState(false)
    const autoOpened = useRef(false)

    useEffect(() => {
        if (initialClientId && !autoOpened.current) {
            autoOpened.current = true
            setComposerOpen(true)
        }
    }, [initialClientId])

    const handleTest = async () => {
        setTestLoading(true)
        try {
            const response = await fetch("/api/email/test", { method: "POST" })
            const data = await response.json().catch(() => null)
            if (response.ok) {
                toast({
                    title: "Correo de prueba enviado",
                    description: "Revisa la bandeja de entrada de tu cuenta.",
                    variant: "success",
                })
            } else {
                toast({
                    title: "No se pudo enviar la prueba",
                    description: data?.error || "Revisa la configuración de correo.",
                    variant: "error",
                })
            }
        } catch (error) {
            console.error("Error sending test email:", error)
            toast({
                title: "Error de conexión",
                description: "No se pudo contactar con el servidor.",
                variant: "error",
            })
        } finally {
            setTestLoading(false)
        }
    }

    return (
        <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                    <h1 className="text-3xl font-bold">Correos</h1>
                    <p className="text-muted-foreground mt-1">
                        Envía mensajes y revisa el historial de correos enviados
                    </p>
                </div>
                <div className="flex flex-wrap gap-2">
                    {canSend && (
                        <Button type="button" variant="outline" onClick={handleTest} disabled={testLoading}>
                            <Send className="mr-2 h-4 w-4" />
                            {testLoading ? "Probando..." : "Enviar prueba"}
                        </Button>
                    )}
                    <Button type="button" onClick={() => setComposerOpen(true)} disabled={!canSend}>
                        <MailPlus className="mr-2 h-4 w-4" />
                        Redactar correo
                    </Button>
                </div>
            </div>

            {!emailConfigured && (
                <div className="flex items-start gap-3 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
                    <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
                    <div>
                        <p className="font-medium">El envío de correo no está configurado</p>
                        <p className="mt-1 text-amber-800">
                            Define <code>EMAIL_TRANSPORT</code>, <code>EMAIL_FROM</code> y las
                            credenciales del proveedor (<code>RESEND_API_KEY</code> o SMTP) en
                            el archivo <code>.env</code>. Consulta el README para configurar
                            el dominio y los registros SPF, DKIM y DMARC.
                        </p>
                    </div>
                </div>
            )}

            {emailConfigured && !canSend && (
                <div className="flex items-start gap-3 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
                    <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
                    <div>
                        <p className="font-medium">Tu cuenta no puede enviar correos</p>
                        <p className="mt-1 text-amber-800">
                            Tu cuenta no está incluida en <code>EMAIL_ALLOWED_USERS</code>.
                            Pide a un administrador que la agregue para poder enviar correos.
                        </p>
                    </div>
                </div>
            )}

            <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0">
                    <CardTitle className="text-lg">Últimos correos enviados</CardTitle>
                    <span className="text-sm text-muted-foreground">{emails.length} registro(s)</span>
                </CardHeader>
                <CardContent>
                    {emails.length === 0 ? (
                        <EmptyState
                            icon={Mail}
                            title="Aún no has enviado correos"
                            description="Los envíos manuales y de documentos aparecerán aquí como interacciones."
                        />
                    ) : (
                        <ul className="divide-y">
                            {emails.map((email) => (
                                <li key={email.id} className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <p className="font-medium">{email.subject ?? "(Sin asunto)"}</p>
                                        <span className="text-xs text-muted-foreground">
                                            {formatDateTime(email.interactionDate)}
                                        </span>
                                    </div>
                                    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                                        <CheckCircle2 className="h-3.5 w-3.5 text-green-600" aria-hidden="true" />
                                        <span>Enviado</span>
                                        {email.client && <span>· {email.client.name}</span>}
                                        {email.deal && <span>· {email.deal.title}</span>}
                                    </div>
                                    {email.notes && (
                                        <p className="line-clamp-2 text-sm text-muted-foreground">
                                            {email.notes}
                                        </p>
                                    )}
                                </li>
                            ))}
                        </ul>
                    )}
                </CardContent>
            </Card>

            <EmailComposer
                open={composerOpen}
                onOpenChange={setComposerOpen}
                endpoint="/api/email/enviar"
                title="Nuevo correo"
                description="El envío se registra como una interacción de tipo email."
                submitLabel="Enviar correo"
                clients={clients}
                deals={deals}
                initialClientId={initialClientId ?? undefined}
                showAssociation
            />
        </div>
    )
}
