"use client"

import { useState, type FormEvent } from "react"
import { useRouter } from "next/navigation"
import { MailPlus, UserPlus } from "lucide-react"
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
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select"
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table"
import { useToast } from "@/components/ui/toast"
import { formatDate, formatDateTime } from "@/lib/utils"
import {
    isWorkspaceRole,
    roleLabel,
    type WorkspaceRole,
} from "@/lib/workspaces/permissions"
import type { InvitationStatus } from "@/lib/workspaces/invitation-rules"
import type {
    TeamInvitationDTO,
    TeamMemberDTO,
    WorkspaceAuditDTO,
} from "@/types/workspace"

interface EquipoClientProps {
    workspaceName: string
    actorRole: WorkspaceRole
    canInvite: boolean
    canInviteAdmin: boolean
    members: TeamMemberDTO[]
    invitations: TeamInvitationDTO[]
    audit: WorkspaceAuditDTO[]
}

const INVITATION_STATUS_LABELS: Record<InvitationStatus, string> = {
    PENDING: "Pendiente",
    ACCEPTED: "Aceptada",
    REVOKED: "Revocada",
    EXPIRED: "Expirada",
}

function invitationBadgeVariant(
    status: InvitationStatus
): "default" | "secondary" | "destructive" | "outline" {
    if (status === "PENDING") return "default"
    if (status === "REVOKED") return "destructive"
    if (status === "EXPIRED") return "outline"
    return "secondary"
}

const AUDIT_LABELS: Record<string, string> = {
    MEMBER_INVITED: "Invitación enviada",
    INVITATION_RESENT: "Invitación reenviada",
    INVITATION_REVOKED: "Invitación revocada",
    INVITATION_ACCEPTED: "Invitación aceptada",
    MEMBER_ROLE_CHANGED: "Rol actualizado",
    MEMBER_REMOVED: "Miembro expulsado",
    OWNERSHIP_TRANSFERRED: "Propiedad transferida",
    EMAIL_CONFIG_UPDATED: "Correo del workspace actualizado",
    EMAIL_CONFIG_TESTED: "Prueba de correo del workspace",
    EMAIL_CONFIG_REMOVED: "Correo propio eliminado",
}

function auditDetail(entry: WorkspaceAuditDTO): string | null {
    const meta = entry.metadata
    if (!meta) return null

    if (
        entry.action === "MEMBER_ROLE_CHANGED" &&
        isWorkspaceRole(meta.from) &&
        isWorkspaceRole(meta.to)
    ) {
        return `${roleLabel(meta.from)} → ${roleLabel(meta.to)}`
    }
    if (entry.action === "OWNERSHIP_TRANSFERRED") {
        const previous = typeof meta.previousOwner === "string" ? meta.previousOwner : null
        const next = typeof meta.newOwner === "string" ? meta.newOwner : null
        if (previous && next) return `${previous} → ${next}`
    }
    if (entry.action.startsWith("EMAIL_CONFIG_")) {
        const provider = typeof meta.provider === "string" ? meta.provider : null
        if (entry.action === "EMAIL_CONFIG_TESTED") {
            const success = meta.success === true ? "exitosa" : "fallida"
            return provider ? `${provider} · prueba ${success}` : `Prueba ${success}`
        }
        return provider
    }
    if (isWorkspaceRole(meta.role)) {
        return roleLabel(meta.role)
    }
    return null
}

async function readErrorMessage(response: Response): Promise<string> {
    const body = await response.json().catch(() => null)
    return (body as { error?: string } | null)?.error ?? "No se pudo completar la acción."
}

export function EquipoClient({
    workspaceName,
    actorRole,
    canInvite,
    canInviteAdmin,
    members,
    invitations,
    audit,
}: EquipoClientProps) {
    const router = useRouter()
    const { toast } = useToast()

    const [inviteOpen, setInviteOpen] = useState(false)
    const [inviteEmail, setInviteEmail] = useState("")
    const [inviteRole, setInviteRole] = useState<"ADMIN" | "MEMBER">("MEMBER")
    const [inviteError, setInviteError] = useState("")
    const [invitePending, setInvitePending] = useState(false)

    const [busy, setBusy] = useState<string | null>(null)
    const [removeTarget, setRemoveTarget] = useState<TeamMemberDTO | null>(null)
    const [transferTarget, setTransferTarget] = useState<TeamMemberDTO | null>(null)
    const [revokeTarget, setRevokeTarget] = useState<TeamInvitationDTO | null>(null)

    function openInviteDialog() {
        setInviteEmail("")
        setInviteRole("MEMBER")
        setInviteError("")
        setInviteOpen(true)
    }

    async function handleInviteSubmit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault()
        setInviteError("")
        setInvitePending(true)
        try {
            const response = await fetch("/api/equipo/invitaciones", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ email: inviteEmail, role: inviteRole }),
            })
            if (!response.ok) {
                setInviteError(await readErrorMessage(response))
                return
            }
            const data = (await response.json()) as { email: string }
            toast({
                title: "Invitación enviada",
                description: `Se envió un enlace de un solo uso a ${data.email}.`,
                variant: "success",
            })
            setInviteOpen(false)
            setInviteEmail("")
            router.refresh()
        } catch {
            setInviteError("Error de conexión. Intenta nuevamente.")
        } finally {
            setInvitePending(false)
        }
    }

    async function handleChangeRole(member: TeamMemberDTO, role: "ADMIN" | "MEMBER") {
        const key = `role:${member.membershipId}`
        if (role === member.role || busy) return
        setBusy(key)
        try {
            const response = await fetch(`/api/equipo/miembros/${member.membershipId}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ role }),
            })
            if (!response.ok) {
                toast({
                    title: "No se pudo cambiar el rol",
                    description: await readErrorMessage(response),
                    variant: "error",
                })
                return
            }
            toast({
                title: "Rol actualizado",
                description: `${member.email} ahora es ${roleLabel(role)}.`,
                variant: "success",
            })
            router.refresh()
        } catch {
            toast({
                title: "Error de conexión",
                description: "No se pudo cambiar el rol.",
                variant: "error",
            })
        } finally {
            setBusy(null)
        }
    }

    async function handleRemoveMember() {
        const target = removeTarget
        if (!target) return
        const key = `remove:${target.membershipId}`
        setBusy(key)
        try {
            const response = await fetch(`/api/equipo/miembros/${target.membershipId}`, {
                method: "DELETE",
            })
            if (!response.ok) {
                toast({
                    title: "No se pudo expulsar al miembro",
                    description: await readErrorMessage(response),
                    variant: "error",
                })
                return
            }
            toast({
                title: "Miembro expulsado",
                description: `${target.email} ya no pertenece a ${workspaceName}.`,
                variant: "success",
            })
            setRemoveTarget(null)
            router.refresh()
        } catch {
            toast({
                title: "Error de conexión",
                description: "No se pudo expulsar al miembro.",
                variant: "error",
            })
        } finally {
            setBusy(null)
        }
    }

    async function handleTransferOwnership() {
        const target = transferTarget
        if (!target) return
        const key = `transfer:${target.membershipId}`
        setBusy(key)
        try {
            const response = await fetch("/api/equipo/transferir", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ membershipId: target.membershipId }),
            })
            if (!response.ok) {
                toast({
                    title: "No se pudo transferir la propiedad",
                    description: await readErrorMessage(response),
                    variant: "error",
                })
                return
            }
            toast({
                title: "Propiedad transferida",
                description: `${target.email} es el nuevo propietario. Tú pasas a Administrador.`,
                variant: "success",
            })
            setTransferTarget(null)
            router.refresh()
        } catch {
            toast({
                title: "Error de conexión",
                description: "No se pudo transferir la propiedad.",
                variant: "error",
            })
        } finally {
            setBusy(null)
        }
    }

    async function handleResendInvitation(invitation: TeamInvitationDTO) {
        const key = `resend:${invitation.id}`
        if (busy) return
        setBusy(key)
        try {
            const response = await fetch(`/api/equipo/invitaciones/${invitation.id}`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ action: "REENVIAR" }),
            })
            if (!response.ok) {
                toast({
                    title: "No se pudo reenviar la invitación",
                    description: await readErrorMessage(response),
                    variant: "error",
                })
                return
            }
            toast({
                title: "Invitación reenviada",
                description: `Se envió un enlace nuevo a ${invitation.email}.`,
                variant: "success",
            })
            router.refresh()
        } catch {
            toast({
                title: "Error de conexión",
                description: "No se pudo reenviar la invitación.",
                variant: "error",
            })
        } finally {
            setBusy(null)
        }
    }

    async function handleRevokeInvitation() {
        const target = revokeTarget
        if (!target) return
        const key = `revoke:${target.id}`
        setBusy(key)
        try {
            const response = await fetch(`/api/equipo/invitaciones/${target.id}`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ action: "REVOCAR" }),
            })
            if (!response.ok) {
                toast({
                    title: "No se pudo revocar la invitación",
                    description: await readErrorMessage(response),
                    variant: "error",
                })
                return
            }
            toast({
                title: "Invitación revocada",
                description: `El enlace enviado a ${target.email} ya no es válido.`,
                variant: "success",
            })
            setRevokeTarget(null)
            router.refresh()
        } catch {
            toast({
                title: "Error de conexión",
                description: "No se pudo revocar la invitación.",
                variant: "error",
            })
        } finally {
            setBusy(null)
        }
    }

    const roleOptions: Array<"ADMIN" | "MEMBER"> = canInviteAdmin
        ? ["ADMIN", "MEMBER"]
        : ["MEMBER"]

    return (
        <div className="space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight">Equipo</h1>
                    <p className="text-sm text-muted-foreground">
                        Miembros, invitaciones pendientes y actividad de {workspaceName}. Tu rol:{" "}
                        {roleLabel(actorRole)}.
                    </p>
                </div>
                {canInvite ? (
                    <Button type="button" onClick={openInviteDialog}>
                        <UserPlus aria-hidden="true" className="h-4 w-4" />
                        Invitar miembro
                    </Button>
                ) : null}
            </div>

            <Card>
                <CardHeader>
                    <CardTitle>Miembros</CardTitle>
                    <CardDescription>
                        {members.length} {members.length === 1 ? "persona" : "personas"} con acceso a este workspace.
                    </CardDescription>
                </CardHeader>
                <CardContent className="p-0">
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Miembro</TableHead>
                                <TableHead>Rol</TableHead>
                                <TableHead>Se unió</TableHead>
                                <TableHead className="text-right">Acciones</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {members.map((member) => (
                                <TableRow key={member.membershipId}>
                                    <TableCell>
                                        <div className="flex flex-wrap items-center gap-2 font-medium">
                                            <span>{member.name ?? "Sin nombre"}</span>
                                            {member.isSelf ? (
                                                <Badge variant="secondary">Tú</Badge>
                                            ) : null}
                                        </div>
                                        <div className="text-xs text-muted-foreground">
                                            {member.email}
                                        </div>
                                    </TableCell>
                                    <TableCell>
                                        {member.canChangeRole ? (
                                            <Select
                                                value={member.role}
                                                onValueChange={(value) =>
                                                    handleChangeRole(
                                                        member,
                                                        value as "ADMIN" | "MEMBER"
                                                    )
                                                }
                                                disabled={busy !== null}
                                            >
                                                <SelectTrigger
                                                    className="h-8 w-40"
                                                    aria-label={`Rol de ${member.email}`}
                                                >
                                                    <SelectValue />
                                                </SelectTrigger>
                                                <SelectContent>
                                                    <SelectItem value="MEMBER">Miembro</SelectItem>
                                                    <SelectItem value="ADMIN">Administrador</SelectItem>
                                                </SelectContent>
                                            </Select>
                                        ) : (
                                            <Badge
                                                variant={
                                                    member.role === "OWNER" ? "default" : "secondary"
                                                }
                                            >
                                                {roleLabel(member.role)}
                                            </Badge>
                                        )}
                                    </TableCell>
                                    <TableCell>{formatDate(member.joinedAt)}</TableCell>
                                    <TableCell className="text-right">
                                        <div className="flex flex-wrap justify-end gap-2">
                                            {member.canTransferOwnership ? (
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    variant="outline"
                                                    onClick={() => setTransferTarget(member)}
                                                >
                                                    Transferir propiedad
                                                </Button>
                                            ) : null}
                                            {member.canRemove ? (
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    variant="destructive"
                                                    onClick={() => setRemoveTarget(member)}
                                                >
                                                    Expulsar
                                                </Button>
                                            ) : null}
                                        </div>
                                    </TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                </CardContent>
            </Card>

            {canInvite ? (
                <Card>
                    <CardHeader>
                        <CardTitle>Invitaciones</CardTitle>
                        <CardDescription>
                            Enlaces de un solo uso con caducidad de 7 días.
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="p-0">
                        {invitations.length === 0 ? (
                            <p className="p-6 text-sm text-muted-foreground">
                                No hay invitaciones registradas.
                            </p>
                        ) : (
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Correo</TableHead>
                                        <TableHead>Rol</TableHead>
                                        <TableHead>Estado</TableHead>
                                        <TableHead>Caduca</TableHead>
                                        <TableHead className="text-right">Acciones</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {invitations.map((invitation) => (
                                        <TableRow key={invitation.id}>
                                            <TableCell>
                                                <div className="font-medium">{invitation.email}</div>
                                                <div className="text-xs text-muted-foreground">
                                                    Enviada {formatDateTime(invitation.createdAt)}
                                                </div>
                                            </TableCell>
                                            <TableCell>{roleLabel(invitation.role)}</TableCell>
                                            <TableCell>
                                                <Badge
                                                    variant={invitationBadgeVariant(invitation.status)}
                                                >
                                                    {INVITATION_STATUS_LABELS[invitation.status]}
                                                </Badge>
                                            </TableCell>
                                            <TableCell>{formatDateTime(invitation.expiresAt)}</TableCell>
                                            <TableCell className="text-right">
                                                {invitation.canManage ? (
                                                    <div className="flex flex-wrap justify-end gap-2">
                                                        <Button
                                                            type="button"
                                                            size="sm"
                                                            variant="outline"
                                                            disabled={busy !== null}
                                                            onClick={() =>
                                                                handleResendInvitation(invitation)
                                                            }
                                                        >
                                                            Reenviar
                                                        </Button>
                                                        {invitation.status === "PENDING" ? (
                                                            <Button
                                                                type="button"
                                                                size="sm"
                                                                variant="destructive"
                                                                disabled={busy !== null}
                                                                onClick={() =>
                                                                    setRevokeTarget(invitation)
                                                                }
                                                            >
                                                                Revocar
                                                            </Button>
                                                        ) : null}
                                                    </div>
                                                ) : null}
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        )}
                    </CardContent>
                </Card>
            ) : null}

            <Card>
                <CardHeader>
                    <CardTitle>Actividad reciente</CardTitle>
                    <CardDescription>
                        Cambios de equipo y roles registrados en este workspace.
                    </CardDescription>
                </CardHeader>
                <CardContent>
                    {audit.length === 0 ? (
                        <p className="text-sm text-muted-foreground">Todavía no hay actividad.</p>
                    ) : (
                        <ul className="divide-y">
                            {audit.map((entry) => {
                                const detail = auditDetail(entry)
                                return (
                                    <li
                                        key={entry.id}
                                        className="flex flex-wrap items-start justify-between gap-2 py-2.5 text-sm"
                                    >
                                        <div>
                                            <p className="font-medium">
                                                {AUDIT_LABELS[entry.action] ?? entry.action}
                                            </p>
                                            <p className="text-xs text-muted-foreground">
                                                {entry.actorEmail}
                                                {entry.targetEmail
                                                    ? ` → ${entry.targetEmail}`
                                                    : ""}
                                                {detail ? ` · ${detail}` : ""}
                                            </p>
                                        </div>
                                        <span className="text-xs text-muted-foreground">
                                            {formatDateTime(entry.createdAt)}
                                        </span>
                                    </li>
                                )
                            })}
                        </ul>
                    )}
                </CardContent>
            </Card>

            <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Invitar miembro</DialogTitle>
                        <DialogDescription>
                            Se enviará un correo a {workspaceName} con un enlace de un solo uso que
                            caduca en 7 días.
                        </DialogDescription>
                    </DialogHeader>
                    <form onSubmit={handleInviteSubmit} className="space-y-4">
                        <div className="space-y-2">
                            <Label htmlFor="invite-email">Correo electrónico</Label>
                            <Input
                                id="invite-email"
                                type="email"
                                required
                                autoComplete="off"
                                placeholder="persona@empresa.cl"
                                value={inviteEmail}
                                onChange={(event) => setInviteEmail(event.target.value)}
                            />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="invite-role">Rol</Label>
                            <Select
                                value={inviteRole}
                                onValueChange={(value) =>
                                    setInviteRole(value as "ADMIN" | "MEMBER")
                                }
                            >
                                <SelectTrigger id="invite-role" aria-label="Rol">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    {roleOptions.map((role) => (
                                        <SelectItem key={role} value={role}>
                                            {roleLabel(role)}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                        {inviteError ? (
                            <p role="alert" className="text-sm text-red-600">
                                {inviteError}
                            </p>
                        ) : null}
                        <DialogFooter className="gap-2">
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => setInviteOpen(false)}
                                disabled={invitePending}
                            >
                                Cancelar
                            </Button>
                            <Button type="submit" disabled={invitePending}>
                                <MailPlus aria-hidden="true" className="h-4 w-4" />
                                {invitePending ? "Enviando..." : "Enviar invitación"}
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            <ConfirmDialog
                open={removeTarget !== null}
                onOpenChange={(open) => {
                    if (!open) setRemoveTarget(null)
                }}
                title="Expulsar miembro"
                description={
                    removeTarget
                        ? `¿Expulsar a ${removeTarget.email} de ${workspaceName}? Perderá el acceso al workspace.`
                        : ""
                }
                confirmLabel="Expulsar"
                loading={busy !== null && busy.startsWith("remove:")}
                onConfirm={() => {
                    void handleRemoveMember()
                }}
            />

            <ConfirmDialog
                open={transferTarget !== null}
                onOpenChange={(open) => {
                    if (!open) setTransferTarget(null)
                }}
                title="Transferir propiedad"
                description={
                    transferTarget
                        ? `¿Transferir la propiedad de ${workspaceName} a ${transferTarget.email}? Pasarás a ser Administrador.`
                        : ""
                }
                confirmLabel="Transferir propiedad"
                loading={busy !== null && busy.startsWith("transfer:")}
                onConfirm={() => {
                    void handleTransferOwnership()
                }}
            />

            <ConfirmDialog
                open={revokeTarget !== null}
                onOpenChange={(open) => {
                    if (!open) setRevokeTarget(null)
                }}
                title="Revocar invitación"
                description={
                    revokeTarget
                        ? `¿Revocar la invitación de ${revokeTarget.email}? El enlace ya no se podrá usar.`
                        : ""
                }
                confirmLabel="Revocar invitación"
                loading={busy !== null && busy.startsWith("revoke:")}
                onConfirm={() => {
                    void handleRevokeInvitation()
                }}
            />
        </div>
    )
}
