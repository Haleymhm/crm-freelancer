import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { getDealsByStage } from "@/lib/dashboard-data"
import { resolveTenantScope } from "@/lib/workspaces/context"
import { parseDateRange } from "@/lib/reports/range"

const noStoreHeaders = {
    "Cache-Control": "no-store, max-age=0",
    Vary: "Cookie",
}

export async function GET(request: NextRequest) {
    try {
        const scope = await resolveTenantScope(await auth())
        if (!scope) {
            return NextResponse.json({ error: "No autorizado" }, { status: 401 })
        }

        const { searchParams } = new URL(request.url)
        const range = parseDateRange(searchParams.get("from"), searchParams.get("to"))
        const raw = await getDealsByStage(scope, range)
        const data = raw.map((item) => ({
            stage: item.stage,
            count: item._count.id,
            value: Number(item._sum.value || 0),
        }))

        return NextResponse.json(data, { headers: noStoreHeaders })
    } catch (error) {
        console.error("report_stages_failed", error)
        return NextResponse.json({ error: "Error al obtener etapas" }, { status: 500 })
    }
}
