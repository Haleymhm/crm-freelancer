import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { quoteSelect } from "@/lib/data/quotes"
import { serializeLineItems } from "@/lib/data/serializers"
import { renderQuotePdf } from "@/lib/pdf"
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
        const quote = await prisma.quote.findFirst({
            where: { id, ...tenantFilter(scope) },
            select: quoteSelect,
        })

        if (!quote) {
            return NextResponse.json({ error: "Cotización no encontrada" }, { status: 404 })
        }

        const pdf = await renderQuotePdf({
            quoteNumber: quote.quoteNumber,
            items: serializeLineItems(quote.items),
            subtotal: Number(quote.subtotal),
            tax: Number(quote.tax),
            total: Number(quote.total),
            validUntil: quote.validUntil?.toISOString() ?? null,
            notes: quote.notes,
            createdAt: quote.createdAt.toISOString(),
            deal: {
                title: quote.deal.title,
                client: quote.deal.client
                    ? {
                          name: quote.deal.client.name,
                          type: quote.deal.client.type,
                      }
                    : null,
            },
        })

        return new NextResponse(new Uint8Array(pdf), {
            headers: {
                "Content-Type": "application/pdf",
                "Content-Disposition": `attachment; filename="${quote.quoteNumber}.pdf"`,
                "Cache-Control": "no-store, max-age=0",
            },
        })
    } catch (error) {
        console.error("quote_pdf_failed", error)
        return NextResponse.json({ error: "No se pudo generar el PDF" }, { status: 500 })
    }
}
