import Link from "next/link"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { auth } from "@/lib/auth"
import { getInvitationPreview } from "@/lib/workspaces/team"
import { normalizeEmail } from "@/lib/workspaces/invitation-token"
import {
    AcceptInvitationButton,
    SignOutAndReturnButton,
} from "@/components/equipo/accept-invitation"

export const dynamic = "force-dynamic"

const UNAVAILABLE_MESSAGES: Record<string, string> = {
    ACCEPTED: "Esta invitación ya fue aceptada. Si ya eres miembro, entra a tu panel.",
    REVOKED: "El propietario o un administrador revocó esta invitación.",
    EXPIRED: "Esta invitación caducó. Pide a un administrador que te envíe una nueva.",
}

function CardShell({
    title,
    description,
    children,
}: {
    title: string
    description?: string
    children: React.ReactNode
}) {
    return (
        <div className="flex min-h-screen items-center justify-center bg-muted/40 p-6">
            <Card className="w-full max-w-md">
                <CardHeader>
                    <CardTitle>{title}</CardTitle>
                    {description ? <CardDescription>{description}</CardDescription> : null}
                </CardHeader>
                <CardContent className="space-y-4">{children}</CardContent>
            </Card>
        </div>
    )
}

export default async function InvitacionPage({
    params,
}: {
    params: Promise<{ token: string }>
}) {
    const { token } = await params
    const preview = await getInvitationPreview(token)

    if (!preview) {
        return (
            <CardShell
                title="Invitación no encontrada"
                description="El enlace no corresponde a una invitación válida."
            >
                <Button asChild className="w-full">
                    <Link href="/login">Ir al inicio de sesión</Link>
                </Button>
            </CardShell>
        )
    }

    if (preview.status !== "PENDING") {
        return (
            <CardShell
                title="Invitación no disponible"
                description={UNAVAILABLE_MESSAGES[preview.status]}
            >
                <Button asChild className="w-full">
                    <Link href="/">Ir al inicio</Link>
                </Button>
            </CardShell>
        )
    }

    const callbackUrl = `/invitaciones/${token}`
    const loginHref = `/login?callbackUrl=${encodeURIComponent(callbackUrl)}`
    const registerHref = `/registro?callbackUrl=${encodeURIComponent(callbackUrl)}`

    const invitationDetails = (
        <div className="rounded-md border bg-muted/40 p-4 text-sm space-y-2">
            <div className="flex items-center justify-between gap-3">
                <span className="text-muted-foreground">Workspace</span>
                <span className="font-medium">{preview.workspaceName}</span>
            </div>
            <div className="flex items-center justify-between gap-3">
                <span className="text-muted-foreground">Rol</span>
                <Badge variant="secondary">{preview.roleLabel}</Badge>
            </div>
            <div className="flex items-center justify-between gap-3">
                <span className="text-muted-foreground">Invitado por</span>
                <span className="font-medium">{preview.inviterName}</span>
            </div>
            <div className="flex items-center justify-between gap-3">
                <span className="text-muted-foreground">Correo invitado</span>
                <span className="font-medium break-all">{preview.email}</span>
            </div>
        </div>
    )

    const session = await auth()

    if (!session?.user?.id || !session.user.email) {
        return (
            <CardShell
                title={`Invitación a ${preview.workspaceName}`}
                description="Inicia sesión o crea una cuenta con el correo invitado para aceptarla. El enlace se conserva después de entrar."
            >
                {invitationDetails}
                <Button asChild className="w-full">
                    <Link href={loginHref}>Iniciar sesión</Link>
                </Button>
                <Button asChild variant="outline" className="w-full">
                    <Link href={registerHref}>Crear cuenta</Link>
                </Button>
            </CardShell>
        )
    }

    if (normalizeEmail(session.user.email) !== normalizeEmail(preview.email)) {
        return (
            <CardShell
                title="Esta invitación es para otro correo"
                description={`La invitación es para ${preview.email}, pero tu sesión es de ${session.user.email}. Cierra sesión e inicia con la cuenta invitada.`}
            >
                <SignOutAndReturnButton callbackUrl={loginHref} />
            </CardShell>
        )
    }

    return (
        <CardShell
            title={`Invitación a ${preview.workspaceName}`}
            description={`${preview.inviterName} te invitó a colaborar como ${preview.roleLabel}.`}
        >
            {invitationDetails}
            <p className="text-xs text-muted-foreground">
                El enlace es de un solo uso y caduca el{" "}
                {new Intl.DateTimeFormat("es-CL", {
                    day: "2-digit",
                    month: "long",
                    year: "numeric",
                }).format(new Date(preview.expiresAt))}
                .
            </p>
            <AcceptInvitationButton token={token} />
        </CardShell>
    )
}
