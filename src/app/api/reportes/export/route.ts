import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { parseDateRange, rangeWhere } from "@/lib/reports/range"
import { toCsv } from "@/lib/reports/csv"
import { markOverdueInvoices } from "@/lib/invoices/status"
import { roundMoney } from "@/lib/money"
import { resolveTenantScope } from "@/lib/workspaces/context"
import { tenantFilter } from "@/lib/workspaces/scope"
import { checkResourceLimit, recordUsageEvent } from "@/lib/usage"
import { limitReachedResponse } from "@/lib/billing/http"

function isoDate(value: Date | null | undefined): string {
    return value ? value.toISOString().slice(0, 10) : ""
}

function money(value: unknown): string {
    return String(roundMoney(Number(value ?? 0)))
}

export async function GET(request: NextRequest) {
    try {
        const scope = await resolveTenantScope(await auth())
        if (!scope) {
            return NextResponse.json({ error: "No autorizado" }, { status: 401 })
        }

        const limit = await checkResourceLimit(scope.workspaceId, "exports")
        if (!limit.allowed) return limitReachedResponse(limit)

        const { searchParams } = new URL(request.url)
        const type = searchParams.get("type") === "invoices" ? "invoices" : "deals"
        const range = parseDateRange(searchParams.get("from"), searchParams.get("to"))
        const rangeFilter = rangeWhere(range)

        let csv: string
        if (type === "deals") {
            const deals = await prisma.deal.findMany({
                where: { ...tenantFilter(scope), ...(rangeFilter && { createdAt: rangeFilter }) },
                orderBy: { createdAt: "desc" },
                take: 5000,
                select: {
                    title: true,
                    stage: true,
                    value: true,
                    expectedCloseDate: true,
                    closedAt: true,
                    createdAt: true,
                    client: { select: { name: true } },
                },
            })

            csv = toCsv(
                [
                    "Título",
                    "Cliente",
                    "Etapa",
                    "Valor",
                    "Cierre estimado",
                    "Cerrado el",
                    "Creado el",
                ],
                deals.map((deal) => [
                    deal.title,
                    deal.client?.name ?? "",
                    deal.stage,
                    money(deal.value),
                    isoDate(deal.expectedCloseDate),
                    isoDate(deal.closedAt),
                    isoDate(deal.createdAt),
                ])
            )
        } else {
            await markOverdueInvoices(scope)

            const invoices = await prisma.invoice.findMany({
                where: { ...tenantFilter(scope), ...(rangeFilter && { createdAt: rangeFilter }) },
                orderBy: { createdAt: "desc" },
                take: 5000,
                select: {
                    invoiceNumber: true,
                    status: true,
                    subtotal: true,
                    tax: true,
                    total: true,
                    dueDate: true,
                    paidAt: true,
                    sentAt: true,
                    createdAt: true,
                    deal: {
                        select: {
                            title: true,
                            client: { select: { name: true } },
                        },
                    },
                },
            })

            csv = toCsv(
                [
                    "Número",
                    "Deal",
                    "Cliente",
                    "Estado",
                    "Subtotal",
                    "Impuesto",
                    "Total",
                    "Vencimiento",
                    "Pagada el",
                    "Enviada el",
                    "Creada el",
                ],
                invoices.map((invoice) => [
                    invoice.invoiceNumber,
                    invoice.deal.title,
                    invoice.deal.client?.name ?? "",
                    invoice.status,
                    money(invoice.subtotal),
                    money(invoice.tax),
                    money(invoice.total),
                    isoDate(invoice.dueDate),
                    isoDate(invoice.paidAt),
                    isoDate(invoice.sentAt),
                    isoDate(invoice.createdAt),
                ])
            )
        }

        await recordUsageEvent({
            workspaceId: scope.workspaceId,
            userId: scope.userId,
            kind: "EXPORT",
            metadata: { type },
        })

        const suffix = [
            range.from ? range.from.toISOString().slice(0, 10) : "inicio",
            range.to ? range.to.toISOString().slice(0, 10) : "hoy",
        ].join("_")

        return new NextResponse(csv, {
            headers: {
                "Content-Type": "text/csv; charset=utf-8",
                "Content-Disposition": `attachment; filename="${type}-${suffix}.csv"`,
                "Cache-Control": "no-store, max-age=0",
            },
        })
    } catch (error) {
        console.error("report_export_failed", error)
        return NextResponse.json({ error: "No se pudo generar el CSV" }, { status: 500 })
    }
}
