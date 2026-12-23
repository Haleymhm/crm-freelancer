import Link from "next/link"
import { AlertTriangle, CheckCircle2, Gauge } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { UpgradeDialog } from "@/components/billing/upgrade-dialog"
import { RESOURCE_META } from "@/lib/billing/entitlements"
import { getPlanDefinition, type Plan } from "@/lib/billing/plans"
import { cn, formatCurrency } from "@/lib/utils"
import type { BillingOverviewDTO } from "@/types/billing"

function nextPlanFor(plan: Plan): Plan | undefined {
    if (plan === "FREE") return "PRO"
    if (plan === "PRO") return "AGENCY"
    return undefined
}

const LEVEL_BAR: Record<string, string> = {
    ok: "bg-primary",
    warning: "bg-amber-500",
    exceeded: "bg-destructive",
}

export function BillingUsageCard({ overview }: { overview: BillingOverviewDTO }) {
    const plan = getPlanDefinition(overview.effectivePlan)
    const nextPlan = nextPlanFor(overview.effectivePlan)
    const trialActive =
        overview.status === "TRIALING" && overview.trialDaysLeft > 0
    const trialExpired =
        overview.status === "TRIALING" && overview.trialDaysLeft === 0

    return (
        <Card data-testid="billing-usage-card">
            <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div>
                    <CardTitle className="flex items-center gap-2 text-lg">
                        <Gauge aria-hidden="true" className="h-5 w-5 text-primary" />
                        Uso de tu plan
                    </CardTitle>
                    <p className="mt-1 text-sm text-muted-foreground">
                        Workspace {overview.workspaceName} · Plan{" "}
                        <span className="font-medium text-foreground">{plan.name}</span>
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                        {overview.billingUnit === "seat"
                            ? `${overview.seats} asiento${overview.seats === 1 ? "" : "s"} × ${formatCurrency(plan.priceClp)} = ${formatCurrency(overview.monthlyPriceClp)} / mes + IVA 19%`
                            : `${formatCurrency(overview.monthlyPriceClp)} / mes + IVA 19%`}
                        {overview.grandfathered ? " · grandfathered" : ""}
                    </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={overview.effectivePlan === "FREE" ? "outline" : "secondary"}>
                        {plan.name}
                    </Badge>
                    {overview.grandfathered ? (
                        <Badge variant="outline">Grandfathered</Badge>
                    ) : null}
                    {trialActive ? (
                        <Badge variant="secondary">
                            Trial: {overview.trialDaysLeft} día
                            {overview.trialDaysLeft === 1 ? "" : "s"}
                        </Badge>
                    ) : null}
                    <Button asChild variant="outline" size="sm">
                        <Link href="/precios">Ver planes</Link>
                    </Button>
                    {nextPlan ? (
                        <UpgradeDialog
                            currentPlan={overview.effectivePlan}
                            targetPlan={nextPlan}
                            seats={overview.seats}
                            triggerLabel="Mejorar plan"
                            triggerSize="sm"
                        />
                    ) : null}
                </div>
            </CardHeader>
            <CardContent className="space-y-4">
                {trialActive ? (
                    <div className="flex items-start gap-2 rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm">
                        <CheckCircle2
                            aria-hidden="true"
                            className="mt-0.5 h-4 w-4 shrink-0 text-primary"
                        />
                        <p>
                            Estás en la prueba gratuita de Pro. Te quedan{" "}
                            <span className="font-medium">
                                {overview.trialDaysLeft} día
                                {overview.trialDaysLeft === 1 ? "" : "s"}
                            </span>
                            ; al terminar, el workspace pasa a Free sin borrar tus datos.
                        </p>
                    </div>
                ) : null}

                {trialExpired || (overview.subscribedPlan !== "FREE" && overview.effectivePlan === "FREE") ? (
                    <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
                        <AlertTriangle
                            aria-hidden="true"
                            className="mt-0.5 h-4 w-4 shrink-0"
                        />
                        <p>
                            Tu trial de {getPlanDefinition(overview.subscribedPlan).name}{" "}
                            terminó. Estás en Free: tus datos siguen disponibles, pero
                            se aplican los límites de Free hasta que actives un plan.
                        </p>
                    </div>
                ) : null}

                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                    {overview.usage.map((item) => {
                        const meta = RESOURCE_META[item.resource]
                        const unit =
                            item.limit === 1 ? meta.unitSingular : meta.unitPlural
                        return (
                            <div
                                key={item.resource}
                                data-testid={`usage-${item.resource}`}
                                className={cn(
                                    "rounded-lg border p-3",
                                    item.level === "exceeded" &&
                                        "border-destructive/50 bg-destructive/5",
                                    item.level === "warning" &&
                                        "border-amber-300 bg-amber-50/50"
                                )}
                            >
                                <div className="flex items-center justify-between gap-2 text-sm">
                                    <span className="font-medium">{item.label}</span>
                                    <span className="tabular-nums text-muted-foreground">
                                        {item.used} /{" "}
                                        {item.limit === null ? "Ilimitado" : item.limit}
                                    </span>
                                </div>
                                {item.limit !== null ? (
                                    <div
                                        className="mt-2 h-2 w-full overflow-hidden rounded-full bg-muted"
                                        role="progressbar"
                                        aria-label={`Uso de ${item.label}`}
                                        aria-valuemin={0}
                                        aria-valuemax={100}
                                        aria-valuenow={item.percent ?? 0}
                                    >
                                        <div
                                            className={cn(
                                                "h-full rounded-full transition-all",
                                                LEVEL_BAR[item.level]
                                            )}
                                            style={{ width: `${item.percent ?? 0}%` }}
                                        />
                                    </div>
                                ) : null}
                                <p
                                    className={cn(
                                        "mt-2 text-xs text-muted-foreground",
                                        item.level === "exceeded" && "text-destructive",
                                        item.level === "warning" && "text-amber-700"
                                    )}
                                >
                                    {item.level === "exceeded" ? (
                                        <>
                                            Límite alcanzado: {item.limit} {unit}.
                                            {nextPlan
                                                ? " Mejora tu plan para seguir."
                                                : " Contacta a soporte para ampliar tu cuenta."}
                                        </>
                                    ) : item.level === "warning" ? (
                                        `Cerca del límite (${item.percent}% usado).`
                                    ) : item.limit === null ? (
                                        "Sin límite en tu plan."
                                    ) : (
                                        `${item.remaining} disponible(s) este período.`
                                    )}
                                </p>
                            </div>
                        )
                    })}
                </div>

                <p className="text-xs text-muted-foreground">
                    Las cuotas mensuales se reinician el día 1 de cada mes (UTC). Al 80%
                    avisamos y al 100% se bloquean las creaciones nuevas sin borrar tus
                    datos.
                </p>
            </CardContent>
        </Card>
    )
}
