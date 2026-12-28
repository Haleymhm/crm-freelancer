"use client"

import { useState, type FormEvent } from "react"
import { useRouter } from "next/navigation"
import { BookOpen, Check, Copy, MailCheck, ShieldAlert } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from "@/components/ui/card"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { useToast } from "@/components/ui/toast"
import {
    EmailProviderGuideDialog,
    type EmailProviderChoice,
} from "@/components/ajustes/email-provider-guide"
import { formatDateTime } from "@/lib/utils"
import type {
    WorkspaceEmailConfigView,
    WorkspaceEmailProviderName,
} from "@/types/workspace-email"

type ProviderChoice = EmailProviderChoice

const PROVIDER_LABELS: Record<WorkspaceEmailProviderName, string> = {
    RESEND: "Resend propio",
    GMAIL_SMTP: "Gmail por SMTP",
    SMTP: "SMTP genérico",
}

const PROVIDER_OPTIONS: Array<{
    value: ProviderChoice
    label: string
    description: string
}> = [
    {
        value: "PLATFORM",
        label: "Usar correo de la plataforma",
        description:
            "La configuración global del servidor. Recomendado si no necesitas remitente propio.",
    },
    {
        value: "RESEND",
        label: "Resend propio",
        description:
            "Remitente de un dominio verificado en tu cuenta Resend (SPF, DKIM y DMARC).",
    },
    {
        value: "GMAIL_SMTP",
        label: "Gmail (SMTP)",
        description:
            "Envía desde una cuenta de Gmail con contraseña de aplicación (requiere 2FA).",
    },
    {
        value: "SMTP",
        label: "SMTP genérico",
        description:
            "Tu propio servidor SMTP con TLS. Solo hosts públicos y puertos permitidos.",
    },
]

function readErrorFromBody(body: unknown): string | null {
    if (!body || typeof body !== "object") return null
    const record = body as {
        error?: unknown
        details?: { fieldErrors?: Record<string, string[] | undefined> }
    }
    const fieldErrors = record.details?.fieldErrors
    if (fieldErrors) {
        for (const messages of Object.values(fieldErrors)) {
            const first = messages?.find(Boolean)
            if (first) return first
        }
    }
    return typeof record.error === "string" ? record.error : null
}

async function readApiError(response: Response, fallback: string): Promise<string> {
    const body = await response.json().catch(() => null)
    return readErrorFromBody(body) ?? fallback
}

export function WorkspaceEmailClient({
    initialView,
    userEmail,
    readOnly,
}: {
    initialView: WorkspaceEmailConfigView
    userEmail: string
    readOnly: boolean
}) {
    const router = useRouter()
    const { toast } = useToast()

    const initialConfig = initialView.config
    const [view, setView] = useState<WorkspaceEmailConfigView>(initialView)
    const [choice, setChoice] = useState<ProviderChoice>(
        initialConfig?.enabled ? initialConfig.provider : "PLATFORM"
    )

    const [fromEmail, setFromEmail] = useState(initialConfig?.fromEmail ?? "")
    const [fromName, setFromName] = useState(initialConfig?.fromName ?? "")
    const [replyTo, setReplyTo] = useState(initialConfig?.replyTo ?? "")

    // Secretos: nunca se precargan; vacío conserva el guardado.
    const [apiKey, setApiKey] = useState("")
    const [webhookSecret, setWebhookSecret] = useState("")
    const [appPassword, setAppPassword] = useState("")
    const [smtpPassword, setSmtpPassword] = useState("")

    const [host, setHost] = useState(initialConfig?.smtp?.host ?? "")
    const [port, setPort] = useState(String(initialConfig?.smtp?.port ?? 587))
    const [secure, setSecure] = useState(initialConfig?.smtp?.secure ?? true)
    const [smtpUser, setSmtpUser] = useState(initialConfig?.smtp?.user ?? "")

    const [saving, setSaving] = useState(false)
    const [testing, setTesting] = useState(false)
    const [deleting, setDeleting] = useState(false)
    const [confirmOpen, setConfirmOpen] = useState(false)
    const [guideProvider, setGuideProvider] = useState<EmailProviderChoice | null>(null)
    const [formError, setFormError] = useState("")
    const [testResult, setTestResult] = useState<{
        ok: boolean
        message: string
    } | null>(null)
    const [copied, setCopied] = useState(false)

    const config = view.config

    function clearSecrets() {
        setApiKey("")
        setWebhookSecret("")
        setAppPassword("")
        setSmtpPassword("")
    }

    function handleChoiceChange(next: ProviderChoice) {
        setChoice(next)
        setFormError("")
        clearSecrets()
    }

    async function refreshView() {
        try {
            const response = await fetch("/api/ajustes/correo", { cache: "no-store" })
            if (!response.ok) return
            const data = (await response.json()) as WorkspaceEmailConfigView
            setView(data)
        } catch {
            // La vista se actualizará en la próxima navegación.
        }
    }

    async function handleSave(event: FormEvent<HTMLFormElement>) {
        event.preventDefault()
        if (choice === "PLATFORM" || saving || readOnly) return
        setSaving(true)
        setFormError("")

        const payload: Record<string, unknown> = {
            provider: choice,
            fromEmail: fromEmail.trim(),
            fromName: fromName.trim(),
            replyTo: replyTo.trim(),
        }

        if (choice === "RESEND") {
            if (apiKey.trim()) payload.apiKey = apiKey.trim()
            if (webhookSecret.trim()) payload.webhookSecret = webhookSecret.trim()
        } else if (choice === "GMAIL_SMTP") {
            if (appPassword.trim()) payload.appPassword = appPassword.trim()
        } else {
            payload.host = host.trim()
            payload.port = Number(port)
            payload.secure = secure
            if (smtpUser.trim()) payload.user = smtpUser.trim()
            if (smtpPassword.trim()) payload.password = smtpPassword.trim()
        }

        try {
            const response = await fetch("/api/ajustes/correo", {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload),
            })
            if (!response.ok) {
                const message = await readApiError(
                    response,
                    "No se pudo guardar la configuración."
                )
                setFormError(message)
                toast({
                    title: "No se pudo guardar",
                    description: message,
                    variant: "error",
                })
                return
            }
            const data = (await response.json()) as WorkspaceEmailConfigView
            setView(data)
            clearSecrets()
            setTestResult(null)
            toast({
                title: "Configuración guardada",
                description:
                    "Envía un correo de prueba para verificar el remitente y las credenciales.",
                variant: "success",
            })
            router.refresh()
        } catch {
            setFormError("Error de conexión. Intenta nuevamente.")
        } finally {
            setSaving(false)
        }
    }

    async function handleTest() {
        if (testing || readOnly) return
        setTesting(true)
        setTestResult(null)
        try {
            const response = await fetch("/api/ajustes/correo/test", {
                method: "POST",
            })
            if (!response.ok) {
                const message = await readApiError(
                    response,
                    "No se pudo enviar el correo de prueba."
                )
                setTestResult({ ok: false, message })
                toast({
                    title: "Prueba fallida",
                    description: message,
                    variant: "error",
                })
            } else {
                const message = `Correo de prueba enviado a ${userEmail}.`
                setTestResult({ ok: true, message })
                toast({
                    title: "Prueba enviada",
                    description: message,
                    variant: "success",
                })
            }
        } catch {
            const message = "Error de conexión. Intenta nuevamente."
            setTestResult({ ok: false, message })
            toast({ title: "Prueba fallida", description: message, variant: "error" })
        } finally {
            await refreshView()
            setTesting(false)
        }
    }

    async function handleDelete() {
        if (deleting || readOnly) return
        setDeleting(true)
        try {
            const response = await fetch("/api/ajustes/correo", { method: "DELETE" })
            if (!response.ok) {
                const message = await readApiError(
                    response,
                    "No se pudo volver al correo de la plataforma."
                )
                toast({
                    title: "No se pudo eliminar",
                    description: message,
                    variant: "error",
                })
                return
            }
            const data = (await response.json()) as WorkspaceEmailConfigView
            setView(data)
            setChoice("PLATFORM")
            clearSecrets()
            setTestResult(null)
            setConfirmOpen(false)
            toast({
                title: "Correo de la plataforma activado",
                description: "Los próximos envíos usarán la configuración global.",
                variant: "success",
            })
            router.refresh()
        } catch {
            toast({
                title: "Error de conexión",
                description: "No se pudo completar la acción.",
                variant: "error",
            })
        } finally {
            setDeleting(false)
        }
    }

    async function handleCopyWebhook() {
        if (!config?.webhookUrl) return
        try {
            await navigator.clipboard.writeText(config.webhookUrl)
            setCopied(true)
            toast({ title: "URL copiada", variant: "success" })
        } catch {
            toast({
                title: "No se pudo copiar",
                description: "Selecciona la URL y cópiala manualmente.",
                variant: "error",
            })
        }
    }

    const providerLabel = config ? PROVIDER_LABELS[config.provider] : null

    return (
        <div className="space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight">Correo del workspace</h1>
                    <p className="text-sm text-muted-foreground">
                        Configura desde qué cuenta o dominio salen las cotizaciones, facturas,
                        correos manuales e invitaciones. Los correos de autenticación siempre usan
                        la configuración de la plataforma.
                    </p>
                </div>
                <Button
                    type="button"
                    variant="outline"
                    onClick={handleTest}
                    disabled={testing || readOnly}
                >
                    <MailCheck aria-hidden="true" className="h-4 w-4" />
                    {testing ? "Enviando prueba..." : "Enviar prueba"}
                </Button>
            </div>

            {readOnly ? (
                <div
                    role="status"
                    className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950"
                >
                    <ShieldAlert aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
                    Estás en una sesión de impersonación: la configuración es de solo lectura y no
                    puedes guardar, probar ni eliminar.
                </div>
            ) : null}

            {!view.encryptionConfigured ? (
                <div
                    role="alert"
                    className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-950"
                >
                    <ShieldAlert aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
                    El servidor no tiene configurada una clave de cifrado válida
                    (EMAIL_CONFIG_ENCRYPTION_KEY). No se pueden guardar credenciales de workspace.
                </div>
            ) : null}

            <Card>
                <CardHeader>
                    <CardTitle className="flex flex-wrap items-center gap-2">
                        Estado actual
                        <Badge variant={view.source === "WORKSPACE" ? "default" : "secondary"}>
                            {view.source === "WORKSPACE"
                                ? "Correo propio del workspace"
                                : "Correo de la plataforma"}
                        </Badge>
                    </CardTitle>
                    <CardDescription>
                        {config
                            ? `Proveedor: ${providerLabel}. Remitente: ${
                                  config.fromName ? `${config.fromName} <${config.fromEmail}>` : config.fromEmail
                              }${config.replyTo ? ` · Responder a: ${config.replyTo}` : ""}`
                            : "Todavía no hay una configuración propia guardada para este workspace."}
                    </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4 text-sm">
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="text-muted-foreground">Plataforma:</span>
                        <Badge variant={view.platformConfigured ? "secondary" : "outline"}>
                            {view.platformConfigured ? "Configurada" : "Sin configurar"}
                        </Badge>
                        {config ? (
                            <>
                                <span className="ml-2 text-muted-foreground">Verificación:</span>
                                <Badge variant={config.lastVerifiedAt ? "default" : "outline"}>
                                    {config.lastVerifiedAt
                                        ? `Verificado el ${formatDateTime(config.lastVerifiedAt)}`
                                        : "Sin probar"}
                                </Badge>
                            </>
                        ) : null}
                    </div>

                    {config?.lastError ? (
                        <div
                            role="alert"
                            className="rounded-md border border-red-200 bg-red-50 p-3 text-red-950"
                        >
                            <p className="font-medium">Último error del proveedor</p>
                            <p>
                                {config.lastErrorAt
                                    ? `${formatDateTime(config.lastErrorAt)} · `
                                    : ""}
                                {config.lastError}
                            </p>
                        </div>
                    ) : null}

                    {config?.webhookUrl ? (
                        <div className="space-y-1.5">
                            <Label htmlFor="resend-webhook-url">
                                URL del webhook de Resend (rebotes, entregas y quejas)
                            </Label>
                            <div className="flex gap-2">
                                <Input
                                    id="resend-webhook-url"
                                    readOnly
                                    value={config.webhookUrl}
                                    className="font-mono text-xs"
                                />
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="icon"
                                    aria-label="Copiar URL del webhook"
                                    onClick={handleCopyWebhook}
                                >
                                    {copied ? (
                                        <Check aria-hidden="true" className="h-4 w-4" />
                                    ) : (
                                        <Copy aria-hidden="true" className="h-4 w-4" />
                                    )}
                                </Button>
                            </div>
                            <p className="text-xs text-muted-foreground">
                                Pégala en Resend como endpoint de eventos del dominio. Solo se
                                aceptan eventos firmados con el secreto de esta configuración.
                            </p>
                        </div>
                    ) : null}

                    {testResult ? (
                        <p
                            role={testResult.ok ? "status" : "alert"}
                            className={
                                testResult.ok
                                    ? "rounded-md border border-emerald-200 bg-emerald-50 p-3 text-emerald-950"
                                    : "rounded-md border border-red-200 bg-red-50 p-3 text-red-950"
                            }
                        >
                            {testResult.message}
                        </p>
                    ) : null}

                    <p className="text-xs text-muted-foreground">
                        &quot;Enviar prueba&quot; envía un correo real a {userEmail} usando la
                        configuración guardada (propia o de plataforma) y consume cuota de correo.
                    </p>
                </CardContent>
            </Card>

            <Card>
                <CardHeader>
                    <CardTitle>Origen del correo</CardTitle>
                    <CardDescription>
                        Elige la configuración con la que se envían los documentos e invitaciones
                        de este workspace.
                    </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                    {PROVIDER_OPTIONS.map((option) => (
                        <div
                            key={option.value}
                            className="flex items-start gap-3 rounded-lg border p-3 text-sm has-[:checked]:border-primary has-[:checked]:bg-accent/40"
                        >
                            <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-3">
                                <input
                                    type="radio"
                                    name="email-provider-choice"
                                    value={option.value}
                                    checked={choice === option.value}
                                    disabled={readOnly || saving}
                                    onChange={() => handleChoiceChange(option.value)}
                                    className="mt-1 h-4 w-4 accent-primary"
                                />
                                <span>
                                    <span className="block font-medium">{option.label}</span>
                                    <span className="block text-xs text-muted-foreground">
                                        {option.description}
                                    </span>
                                </span>
                            </label>
                            <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="shrink-0"
                                aria-label={`Ver manual: ${option.label}`}
                                onClick={() => setGuideProvider(option.value)}
                            >
                                <BookOpen aria-hidden="true" className="h-4 w-4" />
                                Manual
                            </Button>
                        </div>
                    ))}
                </CardContent>
            </Card>

            {choice === "PLATFORM" ? (
                <Card>
                    <CardHeader>
                        <CardTitle>Correo de la plataforma</CardTitle>
                        <CardDescription>
                            {view.platformConfigured
                                ? "Los envíos de negocio usarán la configuración global del servidor."
                                : "La plataforma no tiene transporte configurado; configura un proveedor propio para poder enviar desde este workspace."}
                        </CardDescription>
                    </CardHeader>
                    {config ? (
                        <CardContent className="space-y-3">
                            <p className="text-sm text-muted-foreground">
                                Actualmente hay una configuración propia guardada. Al volver al
                                correo de la plataforma se eliminará y los próximos envíos usarán
                                la global. Los correos ya enviados conservan su historial.
                            </p>
                            <Button
                                type="button"
                                variant="destructive"
                                onClick={() => setConfirmOpen(true)}
                                disabled={readOnly || deleting}
                            >
                                Volver al correo de la plataforma
                            </Button>
                        </CardContent>
                    ) : null}
                </Card>
            ) : (
                <Card>
                    <CardHeader>
                        <div className="flex flex-wrap items-start justify-between gap-2">
                            <CardTitle>{PROVIDER_LABELS[choice]}</CardTitle>
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => setGuideProvider(choice)}
                            >
                                <BookOpen aria-hidden="true" className="h-4 w-4" />
                                Ver manual
                            </Button>
                        </div>
                        <CardDescription>
                            {choice === "RESEND"
                                ? "Usa una API key de Resend y un remitente de un dominio verificado."
                                : choice === "GMAIL_SMTP"
                                  ? "Gmail usa smtp.gmail.com:465 con TLS directo y tu correo como usuario."
                                  : "Solo se permiten hosts públicos, puertos 25/465/587/2525 y TLS obligatorio."}
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                        <form onSubmit={handleSave} className="space-y-4">
                            <div className="grid gap-4 sm:grid-cols-2">
                                <div className="space-y-1.5">
                                    <Label htmlFor="email-from">Correo remitente *</Label>
                                    <Input
                                        id="email-from"
                                        type="email"
                                        required
                                        value={fromEmail}
                                        onChange={(event) => setFromEmail(event.target.value)}
                                        disabled={readOnly || saving}
                                        placeholder="hola@tudominio.cl"
                                    />
                                </div>
                                <div className="space-y-1.5">
                                    <Label htmlFor="email-from-name">Nombre visible</Label>
                                    <Input
                                        id="email-from-name"
                                        value={fromName}
                                        onChange={(event) => setFromName(event.target.value)}
                                        disabled={readOnly || saving}
                                        placeholder="Nombre del workspace"
                                    />
                                </div>
                                <div className="space-y-1.5 sm:col-span-2">
                                    <Label htmlFor="email-reply-to">Responder a (opcional)</Label>
                                    <Input
                                        id="email-reply-to"
                                        type="email"
                                        value={replyTo}
                                        onChange={(event) => setReplyTo(event.target.value)}
                                        disabled={readOnly || saving}
                                        placeholder="Si se omite, se usa el correo de quien envía"
                                    />
                                </div>
                            </div>

                            {choice === "RESEND" ? (
                                <div className="grid gap-4 sm:grid-cols-2">
                                    <div className="space-y-1.5">
                                        <Label htmlFor="resend-api-key">API key de Resend *</Label>
                                        <Input
                                            id="resend-api-key"
                                            type="password"
                                            autoComplete="new-password"
                                            value={apiKey}
                                            onChange={(event) => setApiKey(event.target.value)}
                                            disabled={readOnly || saving}
                                            placeholder={
                                                config?.hasResendApiKey
                                                    ? "Configurada — déjala vacía para conservarla"
                                                    : "re_..."
                                            }
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label htmlFor="resend-webhook-secret">
                                            Secreto de webhook (opcional)
                                        </Label>
                                        <Input
                                            id="resend-webhook-secret"
                                            type="password"
                                            autoComplete="new-password"
                                            value={webhookSecret}
                                            onChange={(event) => setWebhookSecret(event.target.value)}
                                            disabled={readOnly || saving}
                                            placeholder={
                                                config?.hasResendWebhookSecret
                                                    ? "Configurado — déjalo vacío para conservarlo"
                                                    : "whsec_..."
                                            }
                                        />
                                        <p className="text-xs text-muted-foreground">
                                            Sin secreto el envío funciona, pero no se actualizan
                                            entregas, rebotes ni quejas.
                                        </p>
                                    </div>
                                    <p className="text-xs text-muted-foreground sm:col-span-2">
                                        El dominio debe estar verificado en tu cuenta Resend con SPF,
                                        DKIM y DMARC. Si el remitente no pertenece a un dominio
                                        verificado, Resend rechazará el envío.
                                    </p>
                                </div>
                            ) : null}

                            {choice === "GMAIL_SMTP" ? (
                                <div className="space-y-4">
                                    <div className="space-y-1.5">
                                        <Label htmlFor="gmail-app-password">
                                            Contraseña de aplicación *
                                        </Label>
                                        <Input
                                            id="gmail-app-password"
                                            type="password"
                                            autoComplete="new-password"
                                            value={appPassword}
                                            onChange={(event) => setAppPassword(event.target.value)}
                                            disabled={readOnly || saving}
                                            placeholder={
                                                config?.provider === "GMAIL_SMTP" &&
                                                config.hasSmtpPassword
                                                    ? "Configurada — déjala vacía para conservarla"
                                                    : "16 caracteres"
                                            }
                                        />
                                    </div>
                                    <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground">
                                        <li>Requiere verificación en 2 pasos activada en la cuenta.</li>
                                        <li>
                                            Límite de Gmail: aproximadamente 500 destinatarios por día
                                            en cuentas gratuitas.
                                        </li>
                                        <li>
                                            Algunos administradores de Google Workspace desactivan las
                                            contraseñas de aplicación.
                                        </li>
                                        <li>
                                            Sin webhook de rebotes/quejas: el estado queda en enviado o
                                            fallido.
                                        </li>
                                    </ul>
                                </div>
                            ) : null}

                            {choice === "SMTP" ? (
                                <div className="space-y-4">
                                    <div className="grid gap-4 sm:grid-cols-3">
                                        <div className="space-y-1.5 sm:col-span-2">
                                            <Label htmlFor="smtp-host">Servidor SMTP *</Label>
                                            <Input
                                                id="smtp-host"
                                                required
                                                value={host}
                                                onChange={(event) => setHost(event.target.value)}
                                                disabled={readOnly || saving}
                                                placeholder="smtp.tudominio.cl"
                                            />
                                        </div>
                                        <div className="space-y-1.5">
                                            <Label htmlFor="smtp-port">Puerto *</Label>
                                            <select
                                                id="smtp-port"
                                                value={port}
                                                onChange={(event) => setPort(event.target.value)}
                                                disabled={readOnly || saving}
                                                className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
                                            >
                                                <option value="25">25</option>
                                                <option value="465">465</option>
                                                <option value="587">587</option>
                                                <option value="2525">2525</option>
                                            </select>
                                        </div>
                                    </div>
                                    <label className="flex items-start gap-2 text-sm">
                                        <input
                                            type="checkbox"
                                            checked={secure}
                                            onChange={(event) => setSecure(event.target.checked)}
                                            disabled={readOnly || saving}
                                            className="mt-0.5 h-4 w-4 accent-primary"
                                        />
                                        <span>
                                            TLS directo (normalmente puerto 465). Si lo desactivas se
                                            exige STARTTLS al conectar.
                                        </span>
                                    </label>
                                    <div className="grid gap-4 sm:grid-cols-2">
                                        <div className="space-y-1.5">
                                            <Label htmlFor="smtp-user">Usuario SMTP (opcional)</Label>
                                            <Input
                                                id="smtp-user"
                                                value={smtpUser}
                                                onChange={(event) => setSmtpUser(event.target.value)}
                                                disabled={readOnly || saving}
                                                autoComplete="off"
                                            />
                                        </div>
                                        <div className="space-y-1.5">
                                            <Label htmlFor="smtp-password">
                                                Contraseña SMTP {smtpUser.trim() ? "*" : "(opcional)"}
                                            </Label>
                                            <Input
                                                id="smtp-password"
                                                type="password"
                                                autoComplete="new-password"
                                                value={smtpPassword}
                                                onChange={(event) =>
                                                    setSmtpPassword(event.target.value)
                                                }
                                                disabled={readOnly || saving}
                                                placeholder={
                                                    config?.provider === "SMTP" &&
                                                    config.hasSmtpPassword
                                                        ? "Configurada — déjala vacía para conservarla"
                                                        : "Obligatoria si hay usuario"
                                                }
                                            />
                                        </div>
                                    </div>
                                    <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground">
                                        <li>
                                            Solo hosts públicos: se rechazan localhost, IPs privadas o
                                            reservadas y se valida el DNS en cada conexión.
                                        </li>
                                        <li>
                                            Credenciales siempre sobre TLS; no se permiten credenciales
                                            en la URL del servidor.
                                        </li>
                                        <li>
                                            Sin webhook de rebotes/quejas: el estado queda en enviado o
                                            fallido.
                                        </li>
                                    </ul>
                                </div>
                            ) : null}

                            {formError ? (
                                <p
                                    role="alert"
                                    className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-950"
                                >
                                    {formError}
                                </p>
                            ) : null}

                            <div className="flex flex-wrap gap-2">
                                <Button
                                    type="submit"
                                    disabled={saving || readOnly || !view.encryptionConfigured}
                                >
                                    {saving ? "Guardando..." : "Guardar configuración"}
                                </Button>
                            </div>
                        </form>
                    </CardContent>
                </Card>
            )}

            <ConfirmDialog
                open={confirmOpen}
                onOpenChange={setConfirmOpen}
                title="Volver al correo de la plataforma"
                description="Se eliminará la configuración propia del workspace y los próximos envíos usarán la configuración global del servidor."
                confirmLabel="Volver a plataforma"
                variant="destructive"
                loading={deleting}
                onConfirm={handleDelete}
            />

            <EmailProviderGuideDialog
                provider={guideProvider}
                onClose={() => setGuideProvider(null)}
            />
        </div>
    )
}
