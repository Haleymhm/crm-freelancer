import { redirect } from "next/navigation"
import { auth } from "@/lib/auth"
import {
    getDealsByStage,
    getDealsConversion,
    getMonthlyRevenue,
} from "@/lib/dashboard-data"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { RevenueChart } from "@/components/reportes/revenue-chart"
import { ConversionChart } from "@/components/reportes/conversion-chart"
import { DealsByStageChart } from "@/components/reportes/deals-by-stage-chart"

export default async function ReportesPage() {
    const session = await auth()
    if (!session?.user?.id) {
        redirect("/login")
    }

    const userId = session.user.id
    const [revenueData, conversionData, rawStages] = await Promise.all([
        getMonthlyRevenue(userId),
        getDealsConversion(userId),
        getDealsByStage(userId),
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
