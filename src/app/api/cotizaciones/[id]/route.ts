import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { updateQuoteSchema } from "@/lib/validations/quote"
import { isSameOrigin } from "@/lib/http/same-origin"
import { readJsonBody } from "@/lib/http/request"
import { mutationLimiter } from "@/lib/rate-limit"
import {
    isAllowedQuoteTransition,
    QUOTE_STATUSES,
    syncDealStageForQuote,
} from "@/lib/quotes/transitions"

type QuoteItem = {
    productId?: string | null
    description: string
    quantity: number
    unitPrice: number
    total?: number
}

const noStoreHeaders = {
    "Cache-Control": "no-store, max-age=0",
    Vary: "Cookie",
}

const quoteSelect = {
    id: true,
    dealId: true,
    quoteNumber: true,
    status: true,
    items: true,
    subtotal: true,
    tax: true,
    taxRate: true,
    total: true,
    validUntil: true,
    notes: true,
    sentAt: true,
    createdAt: true,
    updatedAt: true,
    deal: {
        select: {
            id: true,
            title: true,
            client: { select: { name: true, type: true } },
        },
    },
}

type QuoteStatus = (typeof QUOTE_STATUSES)[number]

/**
 * Calcula los totales de la cotización en el servidor.
 */
function calculateTotals(
    items: { quantity: number; unitPrice: number }[],
    taxRate: number
) {
    const subtotal = items.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0)
    const tax = subtotal * (taxRate / 100)
    const total = subtotal + tax
    return { subtotal, tax, total }
}

// GET /api/cotizaciones/[id] — Obtiene el detalle de una cotización
export async function GET(
    _request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const session = await auth()
        if (!session?.user?.id) {
            return NextResponse.json({ error: "No autorizado" }, { status: 401 })
        }

        const { id } = await params

        const quote = await prisma.quote.findFirst({
            where: { id, userId: session.user.id },
            select: quoteSelect,
        })

        if (!quote) {
            return NextResponse.json({ error: "Cotización no encontrada" }, { status: 404 })
        }

        return NextResponse.json(quote, { headers: noStoreHeaders })
    } catch (error) {
        console.error("Error fetching quote:", error)
        return NextResponse.json({ error: "Error al obtener cotización" }, { status: 500 })
    }
}

// PUT /api/cotizaciones/[id] — Edita una cotización (solo en BORRADOR)
export async function PUT(
    request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        if (!isSameOrigin(request)) {
            return NextResponse.json({ error: "Origen no permitido" }, { status: 403 })
        }

        const session = await auth()
        if (!session?.user?.id) {
            return NextResponse.json({ error: "No autorizado" }, { status: 401 })
        }

        const { id } = await params

        const existing = await prisma.quote.findFirst({
            where: { id, userId: session.user.id },
        })

        if (!existing) {
            return NextResponse.json({ error: "Cotización no encontrada" }, { status: 404 })
        }

        if (existing.status !== "BORRADOR") {
            return NextResponse.json(
                { error: "Solo se pueden editar cotizaciones en estado BORRADOR" },
                { status: 403 }
            )
        }

        const { success } = await mutationLimiter.limit(`quote:${session.user.id}`)
        if (!success) {
            return NextResponse.json(
                { error: "Demasiadas solicitudes. Intenta más tarde." },
                { status: 429 }
            )
        }

        const body = await readJsonBody(request)
        if (!body.ok) return body.response

        const parsed = updateQuoteSchema.safeParse(body.data)
        if (!parsed.success) {
            return NextResponse.json(
                { error: "Datos inválidos", details: parsed.error.flatten() },
                { status: 400 }
            )
        }

        const { items, taxRate, validUntil, notes } = parsed.data

        const itemsToUpdate = items ?? (existing.items as QuoteItem[])
        const existingSubtotal = Number(existing.subtotal)
        const existingTax = Number(existing.tax)
        const derivedTaxRate =
            existingSubtotal > 0 ? Math.round((existingTax / existingSubtotal) * 10000) / 100 : 16
        const rateToUse = taxRate ?? derivedTaxRate
        const { subtotal, tax, total } = calculateTotals(itemsToUpdate, rateToUse)

        const productIds = [
            ...new Set(
                itemsToUpdate
                    .map((item) => item.productId)
                    .filter((productId): productId is string => Boolean(productId))
            ),
        ]
        if (productIds.length > 0) {
            const ownedProducts = await prisma.product.findMany({
                where: { id: { in: productIds }, userId: session.user.id },
                select: { id: true },
            })
            if (ownedProducts.length !== productIds.length) {
                return NextResponse.json(
                    { error: "Uno o más productos seleccionados no existen" },
                    { status: 400 }
                )
            }
        }

        const processedItems = itemsToUpdate.map((item) => ({
            ...item,
            total: item.quantity * item.unitPrice,
        }))

        const updated = await prisma.quote.update({
            where: { id },
            data: {
                items: processedItems,
                subtotal,
                tax,
                taxRate: rateToUse,
                total,
                ...(validUntil !== undefined && {
                    validUntil: validUntil ? new Date(`${validUntil}T12:00:00Z`) : null,
                }),
                ...(notes !== undefined && {
                    notes: notes || null,
                }),
            },
            select: quoteSelect,
        })

        return NextResponse.json(updated)
    } catch (error) {
        console.error("Error updating quote:", error)
        return NextResponse.json({ error: "Error al actualizar cotización" }, { status: 500 })
    }
}

// PATCH /api/cotizaciones/[id] — Cambia el estado de una cotización y sincroniza el Deal
export async function PATCH(
    request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        if (!isSameOrigin(request)) {
            return NextResponse.json({ error: "Origen no permitido" }, { status: 403 })
        }

        const session = await auth()
        if (!session?.user?.id) {
            return NextResponse.json({ error: "No autorizado" }, { status: 401 })
        }

        const { id } = await params

        const { success } = await mutationLimiter.limit(`quote:${session.user.id}`)
        if (!success) {
            return NextResponse.json(
                { error: "Demasiadas solicitudes. Intenta más tarde." },
                { status: 429 }
            )
        }

        const bodyResult = await readJsonBody(request)
        if (!bodyResult.ok) return bodyResult.response

        const body = bodyResult.data as { status?: string } | null
        const status = body?.status

        if (!status || !QUOTE_STATUSES.includes(status as QuoteStatus)) {
            return NextResponse.json({ error: "Estado inválido" }, { status: 400 })
        }

        const nextStatus = status as QuoteStatus

        const existing = await prisma.quote.findFirst({
            where: { id, userId: session.user.id },
            select: { id: true, dealId: true, status: true, deal: { select: { stage: true } } },
        })

        if (!existing) {
            return NextResponse.json({ error: "Cotización no encontrada" }, { status: 404 })
        }

        if (!isAllowedQuoteTransition(existing.status, nextStatus)) {
            return NextResponse.json(
                { error: "Transición de estado no permitida" },
                { status: 409 }
            )
        }

        // La etapa del deal solo avanza o se cierra; nunca retrocede ni pisa
        // una etapa terminal (ver src/lib/quotes/transitions.ts).
        const dealUpdate = syncDealStageForQuote(nextStatus, existing.deal.stage)

        // Actualización atómica: cotización + deal en una sola transacción
        const [updatedQuote] = await prisma.$transaction([
            prisma.quote.update({
                where: { id },
                data: {
                    status: nextStatus,
                    ...(nextStatus === "ENVIADA" && { sentAt: new Date() }),
                },
                select: quoteSelect,
            }),
            ...(dealUpdate
                ? [
                    prisma.deal.update({
                        where: { id: existing.dealId },
                        data: { stage: dealUpdate.stage, closedAt: dealUpdate.closedAt },
                    }),
                ]
                : []),
        ])

        return NextResponse.json(updatedQuote)
    } catch (error) {
        console.error("Error updating quote status:", error)
        return NextResponse.json({ error: "Error al actualizar estado" }, { status: 500 })
    }
}

// DELETE /api/cotizaciones/[id] — Elimina una cotización (solo en BORRADOR)
export async function DELETE(
    request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        if (!isSameOrigin(request)) {
            return NextResponse.json({ error: "Origen no permitido" }, { status: 403 })
        }

        const session = await auth()
        if (!session?.user?.id) {
            return NextResponse.json({ error: "No autorizado" }, { status: 401 })
        }

        const { id } = await params

        const existing = await prisma.quote.findFirst({
            where: { id, userId: session.user.id },
            select: { id: true, status: true },
        })

        if (!existing) {
            return NextResponse.json({ error: "Cotización no encontrada" }, { status: 404 })
        }

        if (existing.status !== "BORRADOR") {
            return NextResponse.json(
                { error: "Solo se pueden eliminar cotizaciones en estado BORRADOR" },
                { status: 403 }
            )
        }

        const { success } = await mutationLimiter.limit(`quote:${session.user.id}`)
        if (!success) {
            return NextResponse.json(
                { error: "Demasiadas solicitudes. Intenta más tarde." },
                { status: 429 }
            )
        }

        await prisma.quote.delete({ where: { id } })

        return NextResponse.json({ success: true })
    } catch (error) {
        console.error("Error deleting quote:", error)
        return NextResponse.json({ error: "Error al eliminar cotización" }, { status: 500 })
    }
}
