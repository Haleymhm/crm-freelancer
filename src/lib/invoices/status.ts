import "server-only"
import type { InvoiceStatus } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import type { TenantScope } from "@/lib/workspaces/scope"
import { tenantFilter } from "@/lib/workspaces/scope"

/**
 * Una factura está vencida cuando sigue pendiente y su fecha de vencimiento ya
 * pasó (se considera vencida desde el día siguiente).
 */
export function isInvoiceOverdue(
    dueDate: Date | string,
    status: InvoiceStatus,
    now: Date = new Date()
): boolean {
    if (status !== "PENDIENTE") return false
    const startOfToday = new Date(now)
    startOfToday.setUTCHours(0, 0, 0, 0)
    return new Date(dueDate).getTime() < startOfToday.getTime()
}

/**
 * Sincroniza perezosamente el estado de las facturas vencidas del workspace.
 * Se llama antes de listar/leer facturas para que el filtro VENCIDA y el
 * dashboard reflejen la realidad sin depender de un cron externo.
 */
export async function markOverdueInvoices(scope: TenantScope): Promise<number> {
    const startOfToday = new Date()
    startOfToday.setUTCHours(0, 0, 0, 0)

    const result = await prisma.invoice.updateMany({
        where: {
            ...tenantFilter(scope),
            status: "PENDIENTE",
            dueDate: { lt: startOfToday },
        },
        data: { status: "VENCIDA" },
    })

    return result.count
}