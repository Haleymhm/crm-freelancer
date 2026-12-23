import Link from "next/link"
import { headers } from "next/headers"
import { notFound } from "next/navigation"
import { ArrowLeft, FileText, Package, Receipt, Users, Workflow } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table"
import { AdminUserActions } from "@/components/admin/admin-user-actions"
import { AdminUserNoteForm } from "@/components/admin/admin-user-note-form"
import { AdminUserPlanForm } from "@/components/admin/admin-user-plan-form"
import { ImpersonateDialog } from "@/components/admin/impersonate-dialog"
import { requireStaff } from "@/lib/admin/access"
import { ADMIN_AUDIT_ACTIONS, recordAdminAudit } from "@/lib/admin/audit"
import { adminAuditActionLabel } from "@/lib/admin/audit-labels"
import { getAdminUserDetail, listUserAudit, listUserNotes } from "@/lib/admin/users"
import {
    getAdminUserPlan,
    listSubscriptionEvents,
} from "@/lib/billing/subscription"
import { getPlanDefinition } from "@/lib/billing/plans"
import { formatCurrency, formatDateTime } from "@/lib/utils"

const SUBSCRIPTION_EVENT_LABELS: Record<string, string> = {
    TRIAL_STARTED: "Trial iniciado",
    PLAN_ASSIGNED: "Plan asignado",
    SUBSCRIPTION_MIGRATED: "Suscripción migrada",
    SEATS_CHANGED: "Cambio de asientos",
}

function subscriptionEventLabel(kind: string): string {
    return SUBSCRIPTION_EVENT_LABELS[kind] ?? kind
}

export const dynamic = "force-dynamic"

interface AdminUserPageProps {
    params: Promise<{ id: string }>
}

export default async function AdminUserPage({ params }: AdminUserPageProps) {
    const { id } = await params
    const staff = await requireStaff()
    const user = await getAdminUserDetail(id)

    if (!user) {
        notFound()
    }

    const forwardedFor = (await headers()).get("x-forwarded-for")
    const ip = forwardedFor?.split(",")[0]?.trim() ?? null

    await recordAdminAudit({
        actorId: staff.userId,
        actorEmail: staff.email,
        action: ADMIN_AUDIT_ACTIONS.USER_VIEWED,
        targetUserId: user.id,
        targetEmail: user.email,
        ip,
    })

    const [audit, notes, plan] = await Promise.all([
        listUserAudit(user.id),
        listUserNotes(user.id),
        getAdminUserPlan(user.id),
    ])
    const subscriptionEvents = plan
        ? await listSubscriptionEvents(plan.workspaceId, 6)
        : []

    const impersonationBlockedReason =
        user.id === staff.userId
            ? "No puedes impersonar tu propia cuenta."
            : user.role === "STAFF"
              ? "No puedes impersonar a otro miembro del staff."
              : user.suspendedAt
                ? "Reactiva la cuenta antes de impersonarla."
                : undefined

    const usage = [
        { label: "Clientes", value: user.counts.clients, icon: Users },
        { label: "Deals", value: user.counts.deals, icon: Workflow },
        { label: "Cotizaciones", value: user.counts.quotes, icon: FileText },
        { label: "Facturas", value: user.counts.invoices, icon: Receipt },
        { label: "Productos", value: user.counts.products, icon: Package },
    ]

    return (
        <>
            <div className="space-y-3">
                <Button asChild variant="ghost" size="sm" className="-ml-2">
                    <Link href="/admin">
                        <ArrowLeft aria-hidden="true" className="h-4 w-4" />
                        Volver a administración
                    </Link>
                </Button>

                <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                        <h1 className="text-2xl font-bold tracking-tight">
                            {user.name ?? user.email}
                        </h1>
                        <p className="text-sm text-muted-foreground">{user.email}</p>
                    </div>
                    <div className="flex items-center gap-2">
                        <Badge variant={user.role === "STAFF" ? "default" : "outline"}>
                            {user.role === "STAFF" ? "Staff" : "Usuario"}
                        </Badge>
                        <Badge variant={user.emailVerified ? "secondary" : "outline"}>
                            {user.emailVerified ? "Verificado" : "Pendiente"}
                        </Badge>
                        {user.suspendedAt && <Badge variant="destructive">Suspendido</Badge>}
                    </div>
                </div>
            </div>

            <Card>
                <CardHeader>
                    <CardTitle className="text-lg">Cuenta</CardTitle>
                </CardHeader>
                <CardContent>
                    <dl className="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
                        <div>
                            <dt className="text-muted-foreground">Alta</dt>
                            <dd className="font-medium">{formatDateTime(user.createdAt)}</dd>
                        </div>
                        <div>
                            <dt className="text-muted-foreground">Último acceso</dt>
                            <dd className="font-medium">
                                {user.lastLoginAt ? formatDateTime(user.lastLoginAt) : "Nunca"}
                            </dd>
                        </div>
                        <div>
                            <dt className="text-muted-foreground">Verificación de email</dt>
                            <dd className="font-medium">
                                {user.emailVerified ? "Confirmada" : "Pendiente"}
                            </dd>
                        </div>
                        <div>
                            <dt className="text-muted-foreground">Identificador</dt>
                            <dd className="break-all font-mono text-xs">{user.id}</dd>
                        </div>
                        {user.suspendedAt && (
                            <div className="sm:col-span-2">
                                <dt className="text-muted-foreground">
                                    Suspensión ({formatDateTime(user.suspendedAt)})
                                </dt>
                                <dd className="font-medium">
                                    {user.suspensionReason ?? "Sin motivo registrado"}
                                </dd>
                            </div>
                        )}
                    </dl>
                </CardContent>
            </Card>

            <Card>
                <CardHeader>
                    <CardTitle className="text-lg">Plan y facturación</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                    {plan ? (
                        <>
                            <dl className="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
                                <div>
                                    <dt className="text-muted-foreground">Plan efectivo</dt>
                                    <dd className="font-medium">
                                        {getPlanDefinition(plan.plan).name}
                                        {plan.grandfathered ? " (grandfathered)" : ""}
                                    </dd>
                                </div>
                                <div>
                                    <dt className="text-muted-foreground">Estado</dt>
                                    <dd className="font-medium">{plan.status}</dd>
                                </div>
                                <div>
                                    <dt className="text-muted-foreground">Workspace</dt>
                                    <dd className="font-medium">{plan.workspaceName}</dd>
                                </div>
                                <div>
                                    <dt className="text-muted-foreground">Trial</dt>
                                    <dd className="font-medium">
                                        {plan.trialEndsAt
                                            ? formatDateTime(plan.trialEndsAt)
                                            : "Sin trial"}
                                    </dd>
                                </div>
                                <div>
                                    <dt className="text-muted-foreground">Asientos</dt>
                                    <dd className="font-medium">
                                        {plan.seats}
                                        {plan.billingUnit === "seat"
                                            ? ` · ${formatCurrency(plan.monthlyPriceClp)} / mes`
                                            : ""}
                                    </dd>
                                </div>
                                <div className="sm:col-span-2 lg:col-span-1">
                                    <dt className="text-muted-foreground">
                                        Precio de lista
                                    </dt>
                                    <dd className="font-medium">
                                        {formatCurrency(plan.monthlyPriceClp)} / mes
                                        {plan.billingUnit === "seat" ? " (por asiento)" : ""}
                                    </dd>
                                </div>
                            </dl>
                            <AdminUserPlanForm userId={user.id} plan={plan.plan} />
                            {subscriptionEvents.length > 0 ? (
                                <div className="space-y-2 border-t pt-4">
                                    <p className="text-sm font-medium">
                                        Historial de suscripción
                                    </p>
                                    <ul className="space-y-1 text-xs text-muted-foreground">
                                        {subscriptionEvents.map((event) => (
                                            <li key={event.id}>
                                                {formatDateTime(event.createdAt)} ·{" "}
                                                <span className="text-foreground">
                                                    {subscriptionEventLabel(event.kind)}
                                                </span>
                                                {event.newPlan
                                                    ? ` · ${event.previousPlan ? `${event.previousPlan} → ` : ""}${event.newPlan}`
                                                    : ""}
                                                {event.newStatus
                                                    ? ` [${event.newStatus}]`
                                                    : ""}
                                                {event.newSeats !== null
                                                    ? ` · ${event.previousSeats ?? 0} → ${event.newSeats} asiento(s)`
                                                    : ""}
                                                {" · "}
                                                {event.actorEmail}
                                            </li>
                                        ))}
                                    </ul>
                                </div>
                            ) : null}
                        </>
                    ) : (
                        <p className="text-sm text-muted-foreground">
                            El usuario aún no tiene workspace asignado.
                        </p>
                    )}
                </CardContent>
            </Card>

            <Card>
                <CardHeader>
                    <CardTitle className="text-lg">Acciones de soporte</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                    <AdminUserActions
                        userId={user.id}
                        emailVerified={user.emailVerified}
                        suspended={Boolean(user.suspendedAt)}
                        isSelf={user.id === staff.userId}
                    />

                    <div className="space-y-2 border-t pt-4">
                        <p className="text-sm text-muted-foreground">
                            La impersonación muestra el producto como este usuario por un
                            máximo de 30 minutos. Queda auditada y siempre hay un banner
                            visible para salir.
                        </p>
                        <ImpersonateDialog
                            userId={user.id}
                            targetEmail={user.email}
                            disabledReason={impersonationBlockedReason}
                        />
                    </div>
                </CardContent>
            </Card>

            <Card>
                <CardHeader>
                    <CardTitle className="text-lg">Uso del producto</CardTitle>
                </CardHeader>
                <CardContent>
                    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
                        {usage.map((item) => {
                            const Icon = item.icon
                            return (
                                <div
                                    key={item.label}
                                    className="rounded-lg border bg-card/50 p-4"
                                >
                                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                                        <Icon aria-hidden="true" className="h-4 w-4" />
                                        {item.label}
                                    </div>
                                    <p className="mt-1 text-2xl font-bold tabular-nums">
                                        {item.value}
                                    </p>
                                </div>
                            )
                        })}
                    </div>
                </CardContent>
            </Card>

            <Card>
                <CardHeader>
                    <CardTitle className="text-lg">Notas internas</CardTitle>
                </CardHeader>
                <CardContent className="space-y-5">
                    <AdminUserNoteForm userId={user.id} />

                    {notes.length === 0 ? (
                        <p className="text-sm text-muted-foreground">
                            Sin notas internas registradas.
                        </p>
                    ) : (
                        <ul className="space-y-3">
                            {notes.map((note) => (
                                <li key={note.id} className="rounded-lg border p-3">
                                    <p className="whitespace-pre-wrap text-sm">{note.body}</p>
                                    <p className="mt-2 text-xs text-muted-foreground">
                                        {note.authorEmail} · {formatDateTime(note.createdAt)}
                                    </p>
                                </li>
                            ))}
                        </ul>
                    )}
                </CardContent>
            </Card>

            <Card>
                <CardHeader>
                    <CardTitle className="text-lg">Auditoría del usuario</CardTitle>
                </CardHeader>
                <CardContent>
                    {audit.length === 0 ? (
                        <p className="text-sm text-muted-foreground">
                            Sin acciones administrativas registradas.
                        </p>
                    ) : (
                        <div className="overflow-x-auto">
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Fecha</TableHead>
                                        <TableHead>Acción</TableHead>
                                        <TableHead>Staff</TableHead>
                                        <TableHead>IP</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {audit.map((entry) => (
                                        <TableRow key={entry.id}>
                                            <TableCell className="whitespace-nowrap text-sm">
                                                {formatDateTime(entry.createdAt)}
                                            </TableCell>
                                            <TableCell className="text-sm">
                                                {adminAuditActionLabel(entry.action)}
                                            </TableCell>
                                            <TableCell className="text-sm">
                                                {entry.actorEmail}
                                            </TableCell>
                                            <TableCell className="font-mono text-xs text-muted-foreground">
                                                {entry.ip ?? "—"}
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        </div>
                    )}
                </CardContent>
            </Card>
        </>
    )
}
