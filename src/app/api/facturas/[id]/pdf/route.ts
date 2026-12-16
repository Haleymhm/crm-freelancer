import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { invoiceSelect } from "@/lib/data/invoices"
import { serializeLineItems } from "@/lib/data/serializers"
import { renderInvoicePdf } from "@/lib/pdf"
import { resolveTenantScope } from "@/lib/workspaces/context"
import { tenantFilter } from "@/lib/workspaces/scope"

export const runtime = "nodejs"

export async function GET(
    _request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const scope = await resolveTenantScope(await auth())
        if (!scope) {
            return NextResponse.json({ error: "No autorizado" }, { status: 401 })
        }

        const { id } = await params
        const invoice = await prisma.invoice.findFirst({
            where: { id, ...tenantFilter(scope) },
            select: invoiceSelect,
        })

        if (!invoice) {
            return NextResponse.json({ error: "Factura no encontrada" }, { status: 404 })
        }

        const pdf = await renderInvoicePdf({
            invoiceNumber: invoice.invoiceNumber,
            items: serializeLineItems(invoice.items),
            subtotal: Number(invoice.subtotal),
            tax: Number(invoice.tax),
            taxRate: Number(invoice.taxRate),
            total: Number(invoice.total),
            dueDate: invoice.dueDate,
            paidAt: invoice.paidAt,
            sentAt: invoice.sentAt,
            createdAt: invoice.createdAt,
            notes: invoice.notes,
            status: invoice.status,
            deal: {
                title: invoice.deal.title,
                client: invoice.deal.client
                    ? {
                          name: invoice.deal.client.name,
                          type: invoice.deal.client.type,
                      }
                    : null,
            },
        })

        return new NextResponse(new Uint8Array(pdf), {
            headers: {
                "Content-Type": "application/pdf",
                "Content-Disposition": `attachment; filename="${invoice.invoiceNumber}.pdf"`,
                "Cache-Control": "no-store, max-age=0",
            },
        })
    } catch (error) {
        console.error("invoice_pdf_failed", error)
        return NextResponse.json({ error: "No se pudo generar el PDF" }, { status: 500 })
    }
}
