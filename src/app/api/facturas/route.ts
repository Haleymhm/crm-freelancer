import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { createInvoiceSchema } from "@/lib/validations/invoice"
import { isSameOrigin } from "@/lib/http/same-origin"
import { readJsonBody } from "@/lib/http/request"
import { mutationLimiter } from "@/lib/rate-limit"
import { nextInvoiceNumber } from "@/lib/numbering"
import { invoiceSelect, listInvoices } from "@/lib/data/invoices"
import type { InvoiceStatus } from "@prisma/client"

const noStoreHeaders = {
    "Cache-Control": "no-store, max-age=0",
    Vary: "Cookie",
}

export async function GET(request: NextRequest) {
    try {
        const session = await auth()
        if (!session?.user?.id) {
            return NextResponse.json({ error: "No autorizado" }, { status: 401 })
        }

        const { searchParams } = new URL(request.url)
        const statusParam = searchParams.get("status")
        const validStatuses: InvoiceStatus[] = ["PENDIENTE", "PAGADA", "VENCIDA", "CANCELADA"]
        const statusFilter =
            statusParam && validStatuses.includes(statusParam as InvoiceStatus)
                ? (statusParam as InvoiceStatus)
                : null

        const result = await listInvoices({
            userId: session.user.id,
            dealId: searchParams.get("dealId"),
            status: statusFilter,
            search: searchParams.get("q") ?? searchParams.get("search"),
            cursor: searchParams.get("cursor"),
            limit: searchParams.get("limit"),
        })

        return NextResponse.json(result, { headers: noStoreHeaders })
    } catch (error) {
        console.error("invoices_fetch_failed", error)
        return NextResponse.json({ error: "Error al obtener facturas" }, { status: 500 })
    }
}

export async function POST(request: NextRequest) {
    if (!isSameOrigin(request)) {
        return NextResponse.json({ error: "Origen no permitido" }, { status: 403 })
    }

    const session = await auth()
    if (!session?.user?.id) {
        return NextResponse.json({ error: "No autorizado" }, { status: 401 })
    }

    const { success } = await mutationLimiter.limit(`inv:${session.user.id}`)
    if (!success) {
        return NextResponse.json({ error: "Demasiadas solicitudes" }, { status: 429 })
    }

    const userId = session.user.id

    const bodyResult = await readJsonBody(request)
    if (!bodyResult.ok) return bodyResult.response

    const parsed = createInvoiceSchema.safeParse(bodyResult.data)
    if (!parsed.success) {
        return NextResponse.json(
            { error: "Datos inválidos", details: parsed.error.flatten() },
            { status: 400 }
        )
    }

    const { dealId, quoteId, items, taxRate, dueDate, notes, status } = parsed.data

    const deal = await prisma.deal.findFirst({
        where: { id: dealId, userId: session.user.id },
        select: { id: true },
    })
    if (!deal) {
        return NextResponse.json({ error: "Deal no encontrado" }, { status: 404 })
    }

    let verifiedQuote: { id: string; taxRate: unknown } | null = null
    if (quoteId && quoteId !== "none") {
        verifiedQuote = await prisma.quote.findFirst({
            where: { id: quoteId, userId: session.user.id },
            select: { id: true, taxRate: true },
        })
        if (!verifiedQuote) {
            return NextResponse.json({ error: "Cotización no encontrada" }, { status: 404 })
        }
    }

    // Si la factura viene de una cotización, se usa el impuesto guardado en la
    // cotización en lugar del que envíe el cliente. Así no se aplica dos veces
    // el impuesto al copiar los ítems.
    const rate = verifiedQuote ? Number(verifiedQuote.taxRate) : (taxRate ?? 16)
    const subtotal = items.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0)
    const tax = subtotal * (rate / 100)
    const total = subtotal + tax
    const processedItems = items.map((item) => ({
        ...item,
        total: item.quantity * item.unitPrice,
    }))

    const maxRetries = 3
    for (let attempt = 0; attempt < maxRetries; attempt++) {
        try {
            const invoice = await prisma.$transaction(async (tx) => {
                const invoiceNumber = await nextInvoiceNumber(tx, userId)

                return tx.invoice.create({
                    data: {
                        userId,
                        dealId: deal.id,
                        quoteId: verifiedQuote?.id ?? null,
                        invoiceNumber,
                        items: processedItems,
                        subtotal,
                        tax,
                        taxRate: rate,
                        total,
                        status,
                        dueDate: new Date(`${dueDate}T12:00:00Z`),
                        paidAt: status === "PAGADA" ? new Date() : null,
                        notes: notes || null,
                    },
                    select: invoiceSelect,
                })
            })

            return NextResponse.json(invoice, { status: 201 })
        } catch (error) {
            const prismaError = error as { code?: string }
            if (prismaError.code === "P2002" && attempt < maxRetries - 1) {
                continue
            }
            console.error("invoice_create_failed", error)
            return NextResponse.json({ error: "Error al crear factura" }, { status: 500 })
        }
    }

    return NextResponse.json({ error: "Error al crear factura" }, { status: 500 })
}
