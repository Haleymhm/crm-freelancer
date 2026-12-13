import { redirect } from "next/navigation"
import { auth } from "@/lib/auth"
import {
    getDealsByStage,
    getDealsConversion,
    getMonthlyRevenue,
    getReportSummary,
} from "@/lib/dashboard-data"
import { parseDateRange, formatRangeLabel } from "@/lib/reports/range"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { RevenueChart } from "@/components/reportes/revenue-chart"
import { ConversionChart } from "@/components/reportes/conversion-chart"
import { DealsByStageChart } from "@/components/reportes/deals-by-stage-chart"
import { ReportFilters } from "@/components/reportes/report-filters"
import { formatCurrency } from "@/lib/utils"

interface ReportesPageProps {
    searchParams: Promise<{ from?: string; to?: string }>
}

export default async function ReportesPage({ searchParams }: ReportesPageProps) {
    const session = await auth()
    if (!session?.user?.id) {
        redirect("/login")
    }

    const resolved = await searchParams
    const range = parseDateRange(resolved.from, resolved.to)
    const userId = session.user.id

    const [revenueData, conversionData, rawStages, summary] = await Promise.all([
        getMonthlyRevenue(userId, range),
        getDealsConversion(userId, range),
        getDealsByStage(userId, range),
        getReportSummary(userId, range),
    ])

    const stageData = rawStages.map((item) => ({
        stage: item.stage,
        count: item._count.id,
        value: Number(item._sum.value || 0),
    }))

    return (
        <div className="space-y-6">
            <div>
                <h1 className="text-3xl font-bold">Reportes</h1>
                <p className="text-muted-foreground mt-1">
                    Análisis de ingresos, conversión y etapas del pipeline
                </p>
                <p className="text-sm text-muted-foreground mt-1">
                    Período: <span className="font-medium">{formatRangeLabel(range)}</span>
                </p>
            </div>

            <ReportFilters
                initialFrom={resolved.from ?? ""}
                initialTo={resolved.to ?? ""}
            />

            <div className="grid gap-4 md:grid-cols-3">
                <SummaryCard
                    title="Deals ganados"
                    value={`${summary.wonCount}`}
                    description={`Valor: ${formatCurrency(summary.wonValue)}`}
                />
                <SummaryCard
                    title="Facturado"
                    value={formatCurrency(summary.invoicedTotal)}
                    description={`${summary.invoicedCount} factura(s) emitidas`}
                />
                <SummaryCard
                    title="Por cobrar"
                    value={formatCurrency(summary.pendingTotal)}
                    description={
                        summary.overdueCount > 0
                            ? `${summary.overdueCount} factura(s) vencidas`
                            : "Sin facturas vencidas"
                    }
                />
            </div>

            <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
                <Card className="lg:col-span-2">
                    <CardHeader>
                        <CardTitle>Ingresos Mensuales</CardTitle>
                    </CardHeader>
                    <CardContent>
                        <RevenueChart data={revenueData} />
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader>
                        <CardTitle>Tasa de Conversión</CardTitle>
                    </CardHeader>
                    <CardContent className="flex justify-center">
                        <ConversionChart
                            won={conversionData.won}
                            lost={conversionData.lost}
                            active={conversionData.active}
                        />
                    </CardContent>
                </Card>

                <Card className="lg:col-span-3">
                    <CardHeader>
                        <CardTitle>Distribución de Deals por Etapa</CardTitle>
                    </CardHeader>
                    <CardContent>
                        {stageData.length === 0 ? (
                            <p className="py-12 text-center text-sm text-muted-foreground">
                                Aún no hay oportunidades registradas para mostrar por etapa.
                            </p>
                        ) : (
                            <DealsByStageChart data={stageData} />
                        )}
                    </CardContent>
                </Card>
            </div>
        </div>
    )
}

function SummaryCard({
    title,
    value,
    description,
}: {
    title: string
    value: string
    description: string
}) {
    return (
        <Card>
            <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">
                    {title}
                </CardTitle>
            </CardHeader>
            <CardContent>
                <p className="text-2xl font-bold">{value}</p>
                <p className="text-xs text-muted-foreground mt-1">{description}</p>
            </CardContent>
        </Card>
    )
}
