import Link from "next/link"
import { Activity, MailCheck, Receipt, Search, ShieldCheck, Users } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { EmptyState } from "@/components/ui/empty-state"
import { Input } from "@/components/ui/input"
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table"
import { getAdminOverview, listAdminUsers } from "@/lib/admin/users"
import { formatDateTime } from "@/lib/utils"

export const dynamic = "force-dynamic"

interface AdminPageProps {
    searchParams: Promise<{ q?: string; cursor?: string }>
}

function buildQuery(search: string, cursor?: string | null) {
    const params = new URLSearchParams()
    if (search) params.set("q", search)
    if (cursor) params.set("cursor", cursor)
    const query = params.toString()
    return query ? `?${query}` : ""
}

export default async function AdminPage({ searchParams }: AdminPageProps) {
    const resolved = await searchParams
    const search = resolved.q?.trim() ?? ""
    const cursor = resolved.cursor ?? null

    const [overview, users] = await Promise.all([
        getAdminOverview(),
        listAdminUsers({ search, cursor }),
    ])

    const shown = users.items.length

    return (
        <>
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight">Administración</h1>
                    <p className="text-sm text-muted-foreground">
                        Cuentas, uso del producto y trazabilidad de soporte.
                    </p>
                </div>
                <Badge variant="secondary" className="gap-1.5">
                    <ShieldCheck aria-hidden="true" className="h-3.5 w-3.5" />
                    Acceso staff
                </Badge>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Card>
                    <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
                        <CardTitle className="text-sm font-medium">Usuarios</CardTitle>
                        <Users aria-hidden="true" className="h-4 w-4 text-muted-foreground" />
                    </CardHeader>
                    <CardContent>
                        <p className="text-2xl font-bold tabular-nums">{overview.totalUsers}</p>
                        <p className="text-xs text-muted-foreground">
                            {overview.staffUsers} staff · {overview.newUsersThisMonth} nuevos este mes
                        </p>
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
                        <CardTitle className="text-sm font-medium">Verificados</CardTitle>
                        <MailCheck aria-hidden="true" className="h-4 w-4 text-muted-foreground" />
                    </CardHeader>
                    <CardContent>
                        <p className="text-2xl font-bold tabular-nums">{overview.verifiedUsers}</p>
                        <p className="text-xs text-muted-foreground">Email confirmado</p>
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
                        <CardTitle className="text-sm font-medium">Activos (7 días)</CardTitle>
                        <Activity aria-hidden="true" className="h-4 w-4 text-muted-foreground" />
                    </CardHeader>
                    <CardContent>
                        <p className="text-2xl font-bold tabular-nums">
                            {overview.activeUsersLast7Days}
                        </p>
                        <p className="text-xs text-muted-foreground">Con inicio de sesión reciente</p>
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
                        <CardTitle className="text-sm font-medium">Documentos</CardTitle>
                        <Receipt aria-hidden="true" className="h-4 w-4 text-muted-foreground" />
                    </CardHeader>
                    <CardContent>
                        <p className="text-2xl font-bold tabular-nums">
                            {overview.totalQuotes + overview.totalInvoices}
                        </p>
                        <p className="text-xs text-muted-foreground">
                            {overview.totalQuotes} cotizaciones · {overview.totalInvoices} facturas
                        </p>
                    </CardContent>
                </Card>
            </div>

            <Card>
                <CardHeader className="gap-4">
                    <CardTitle className="text-lg">Usuarios</CardTitle>
                    <form action="/admin" method="get" className="flex flex-wrap gap-2">
                        <Input
                            type="search"
                            name="q"
                            defaultValue={search}
                            placeholder="Buscar por email, nombre o RUT"
                            aria-label="Buscar usuarios"
                            className="max-w-sm"
                        />
                        <Button type="submit" variant="outline">
                            <Search aria-hidden="true" className="h-4 w-4" />
                            Buscar
                        </Button>
                        {search && (
                            <Button asChild variant="ghost">
                                <Link href="/admin">Limpiar</Link>
                            </Button>
                        )}
                    </form>
                </CardHeader>
                <CardContent className="space-y-4">
                    {shown === 0 ? (
                        <EmptyState
                            icon={Users}
                            title="Sin resultados"
                            description={
                                search
                                    ? `No hay usuarios que coincidan con "${search}".`
                                    : "Todavía no hay cuentas registradas."
                            }
                        />
                    ) : (
                        <div className="overflow-x-auto">
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Usuario</TableHead>
                                        <TableHead>Rol</TableHead>
                                        <TableHead>Verificación</TableHead>
                                        <TableHead>Último acceso</TableHead>
                                        <TableHead>Uso</TableHead>
                                        <TableHead>Alta</TableHead>
                                        <TableHead className="text-right">Acciones</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {users.items.map((user) => (
                                        <TableRow key={user.id}>
                                            <TableCell>
                                                <div className="font-medium">
                                                    {user.name ?? "Sin nombre"}
                                                </div>
                                                <div className="text-xs text-muted-foreground">
                                                    {user.email}
                                                </div>
                                                {user.suspendedAt && (
                                                    <Badge
                                                        variant="destructive"
                                                        className="mt-1"
                                                    >
                                                        Suspendido
                                                    </Badge>
                                                )}
                                            </TableCell>
                                            <TableCell>
                                                <Badge
                                                    variant={
                                                        user.role === "STAFF"
                                                            ? "default"
                                                            : "outline"
                                                    }
                                                >
                                                    {user.role === "STAFF" ? "Staff" : "Usuario"}
                                                </Badge>
                                            </TableCell>
                                            <TableCell>
                                                <Badge
                                                    variant={
                                                        user.emailVerified ? "secondary" : "outline"
                                                    }
                                                >
                                                    {user.emailVerified
                                                        ? "Verificado"
                                                        : "Pendiente"}
                                                </Badge>
                                            </TableCell>
                                            <TableCell className="whitespace-nowrap text-sm">
                                                {user.lastLoginAt
                                                    ? formatDateTime(user.lastLoginAt)
                                                    : "Nunca"}
                                            </TableCell>
                                            <TableCell className="text-sm text-muted-foreground">
                                                {user.counts.clients} clientes ·{" "}
                                                {user.counts.quotes} cotiz. ·{" "}
                                                {user.counts.invoices} fact.
                                            </TableCell>
                                            <TableCell className="whitespace-nowrap text-sm">
                                                {formatDateTime(user.createdAt)}
                                            </TableCell>
                                            <TableCell className="text-right">
                                                <Button asChild variant="outline" size="sm">
                                                    <Link
                                                        href={`/admin/usuarios/${user.id}`}
                                                        prefetch={false}
                                                    >
                                                        Ver
                                                    </Link>
                                                </Button>
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4 text-sm text-muted-foreground">
                        <p className="tabular-nums">
                            Mostrando <span className="font-medium text-foreground">{shown}</span> de{" "}
                            <span className="font-medium text-foreground">{users.total}</span>{" "}
                            {users.total === 1 ? "usuario" : "usuarios"}
                        </p>
                        <div className="flex items-center gap-2">
                            {cursor && (
                                <Button asChild variant="outline" size="sm">
                                    <Link href={`/admin${buildQuery(search)}`}>
                                        Primera página
                                    </Link>
                                </Button>
                            )}
                            {users.nextCursor && (
                                <Button asChild variant="outline" size="sm">
                                    <Link
                                        href={`/admin${buildQuery(search, users.nextCursor)}`}
                                    >
                                        Siguiente
                                    </Link>
                                </Button>
                            )}
                        </div>
                    </div>
                </CardContent>
            </Card>
        </>
    )
}
