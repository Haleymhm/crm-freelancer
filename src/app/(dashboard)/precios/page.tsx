import { redirect } from "next/navigation"
import { Check } from "lucide-react"
import { BillingUsageCard } from "@/components/billing/billing-usage-card"
import { UpgradeDialog } from "@/components/billing/upgrade-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
    Card,
    CardContent,
    CardHeader,
    CardTitle,
} from "@/components/ui/card"
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table"
import {
    USAGE_RESOURCES,
    RESOURCE_META,
    getPlanLimit,
} from "@/lib/billing/entitlements"
import {
    PLANS,
    PLAN_LIST,
    calculatePlanMonthlyPrice,
    formatLimitValue,
} from "@/lib/billing/plans"
import { getTenantScope } from "@/lib/workspaces/context"
import { getBillingOverview } from "@/lib/usage"
import { formatCurrency } from "@/lib/utils"

export const dynamic = "force-dynamic"

export default async function PreciosPage() {
    const scope = await getTenantScope()
    if (!scope) redirect("/login")

    const overview = await getBillingOverview(scope.workspaceId)
    if (!overview) redirect("/")

    const currentIndex = PLANS.indexOf(overview.effectivePlan)

    return (
        <div className="space-y-6">
            <div>
                <h1 className="text-3xl font-bold">Planes y precios</h1>
                <p className="mt-1 text-muted-foreground">
                    Elige el plan para tu workspace. Los precios están en pesos
                    chilenos (CLP) y el IVA de 19% no está incluido.
                </p>
            </div>

            <BillingUsageCard overview={overview} />

            <div className="grid gap-4 lg:grid-cols-3">
                {PLAN_LIST.map((plan) => {
                    const isCurrent = plan.id === overview.effectivePlan
                    const planIndex = PLANS.indexOf(plan.id)
                    const isUpgrade = planIndex > currentIndex
                    const isLower = planIndex < currentIndex
                    const planMonthly = calculatePlanMonthlyPrice(
                        plan.id,
                        overview.seats
                    )

                    return (
                        <Card
                            key={plan.id}
                            data-testid={`plan-card-${plan.id}`}
                            className={
                                plan.id === "PRO"
                                    ? "border-primary shadow-sm"
                                    : undefined
                            }
                        >
                            <CardHeader className="space-y-2">
                                <div className="flex items-center justify-between gap-2">
                                    <CardTitle className="text-xl">
                                        {plan.name}
                                    </CardTitle>
                                    {plan.id === "PRO" ? (
                                        <Badge>Recomendado</Badge>
                                    ) : null}
                                    {isCurrent ? (
                                        <Badge variant="secondary">Tu plan actual</Badge>
                                    ) : null}
                                </div>
                                <p className="text-sm text-muted-foreground">
                                    {plan.tagline}
                                </p>
                                <div>
                                    <p className="text-3xl font-bold">
                                        {formatCurrency(plan.priceClp)}
                                        <span className="text-sm font-normal text-muted-foreground">
                                            {plan.billingUnit === "seat"
                                                ? " / asiento / mes"
                                                : plan.priceClp > 0
                                                  ? " / mes"
                                                  : ""}
                                        </span>
                                    </p>
                                    <p className="mt-1 text-xs text-muted-foreground">
                                        {plan.priceClp > 0
                                            ? "+ IVA 19%"
                                            : "Sin costo, para siempre"}
                                    </p>
                                    {plan.billingUnit === "seat" ? (
                                        <p className="mt-1 text-xs text-muted-foreground">
                                            Con {overview.seats} asiento
                                            {overview.seats === 1 ? "" : "s"}:{" "}
                                            {formatCurrency(planMonthly)} / mes
                                        </p>
                                    ) : null}
                                </div>
                            </CardHeader>
                            <CardContent className="space-y-4">
                                <ul className="space-y-2 text-sm">
                                    {plan.highlights.map((highlight) => (
                                        <li
                                            key={highlight}
                                            className="flex items-start gap-2"
                                        >
                                            <Check
                                                aria-hidden="true"
                                                className="mt-0.5 h-4 w-4 shrink-0 text-primary"
                                            />
                                            <span>{highlight}</span>
                                        </li>
                                    ))}
                                </ul>

                                {isCurrent ? (
                                    <Button type="button" variant="outline" disabled className="w-full">
                                        Tu plan actual
                                    </Button>
                                ) : isUpgrade ? (
                                    <UpgradeDialog
                                        currentPlan={overview.effectivePlan}
                                        targetPlan={plan.id}
                                        seats={overview.seats}
                                        triggerLabel={`Elegir ${plan.name}`}
                                        triggerClassName="w-full"
                                    />
                                ) : isLower ? (
                                    <Button type="button" variant="outline" disabled className="w-full">
                                        Plan inferior
                                    </Button>
                                ) : (
                                    <Button type="button" variant="outline" disabled className="w-full">
                                        Disponible vía soporte
                                    </Button>
                                )}
                            </CardContent>
                        </Card>
                    )
                })}
            </div>

            <Card>
                <CardHeader>
                    <CardTitle className="text-lg">Límites por plan</CardTitle>
                </CardHeader>
                <CardContent className="overflow-x-auto">
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Recurso</TableHead>
                                {PLAN_LIST.map((plan) => (
                                    <TableHead key={plan.id}>{plan.name}</TableHead>
                                ))}
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {USAGE_RESOURCES.map((resource) => (
                                <TableRow key={resource}>
                                    <TableCell className="font-medium">
                                        {RESOURCE_META[resource].label}
                                    </TableCell>
                                    {PLAN_LIST.map((plan) => (
                                        <TableCell key={plan.id} className="tabular-nums">
                                            {formatLimitValue(
                                                getPlanLimit(plan.id, resource)
                                            )}
                                        </TableCell>
                                    ))}
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                    <p className="mt-4 text-xs text-muted-foreground">
                        El pago en línea con tarjeta llegará en una próxima fase. Mientras
                        tanto, un administrador o soporte puede asignar el plan
                        manualmente. Al 80% de cada cuota verás un aviso y al 100% se
                        bloquean las creaciones nuevas conservando tus datos.
                    </p>
                </CardContent>
            </Card>
        </div>
    )
}
