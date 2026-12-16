import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { createQuoteSchema } from "@/lib/validations/quote"
import { isSameOrigin } from "@/lib/http/same-origin"
import { readJsonBody } from "@/lib/http/request"
import { mutationLimiter } from "@/lib/rate-limit"
import { nextQuoteNumber } from "@/lib/numbering"
import { listQuotes, quoteSelect } from "@/lib/data/quotes"
import { resolveTenantScope } from "@/lib/workspaces/context"
import { tenantFilter } from "@/lib/workspaces/scope"
import { calculateLineTotal, calculateTotals } from "@/lib/money"
import { checkResourceLimit } from "@/lib/usage"
import { limitReachedResponse } from "@/lib/billing/http"

const noStoreHeaders = {
    "Cache-Control": "no-store, max-age=0",
    Vary: "Cookie",
}

// GET /api/cotizaciones — Lista cotizaciones paginadas del usuario autenticado
export async function GET(request: NextRequest) {
    try {
        const scope = await resolveTenantScope(await auth())
        if (!scope) {
            return NextResponse.json({ error: "No autorizado" }, { status: 401 })
        }

        const { searchParams } = new URL(request.url)
        const dealId = searchParams.get("dealId")
        const status = searchParams.get("status")

        const validStatuses = ["BORRADOR", "ENVIADA", "ACEPTADA", "RECHAZADA"] as const
        type QuoteStatus = (typeof validStatuses)[number]

        const statusFilter =
            status && validStatuses.includes(status as QuoteStatus)
                ? (status as QuoteStatus)
                : null

        const result = await listQuotes({
            scope,
            dealId,
            status: statusFilter,
            search: searchParams.get("q") ?? searchParams.get("search"),
            cursor: searchParams.get("cursor"),
            limit: searchParams.get("limit"),
        })

        return NextResponse.json(result, { headers: noStoreHeaders })
    } catch (error) {
        console.error("Error fetching quotes:", error)
        return NextResponse.json({ error: "Error al obtener cotizaciones" }, { status: 500 })
    }
}

// POST /api/cotizaciones — Crea una nueva cotización
export async function POST(request: NextRequest) {
    if (!isSameOrigin(request)) {
        return NextResponse.json({ error: "Origen no permitido" }, { status: 403 })
    }

    const scope = await resolveTenantScope(await auth())
    if (!scope) {
        return NextResponse.json({ error: "No autorizado" }, { status: 401 })
    }

    const { success } = await mutationLimiter.limit(`quote:${scope.userId}`)
    if (!success) {
        return NextResponse.json(
            { error: "Demasiadas solicitudes. Intenta más tarde." },
            { status: 429 }
        )
    }

    const body = await readJsonBody(request)
    if (!body.ok) return body.response

    const parsed = createQuoteSchema.safeParse(body.data)
    if (!parsed.success) {
        return NextResponse.json(
            { error: "Datos inválidos", details: parsed.error.flatten() },
            { status: 400 }
        )
    }

    const { dealId, items, taxRate, validUntil, notes } = parsed.data

    const productIds = [
        ...new Set(
            items
                .map((item) => item.productId)
                .filter((productId): productId is string => Boolean(productId))
        ),
    ]

    const [deal, ownedProducts] = await Promise.all([
        prisma.deal.findFirst({
            where: { id: dealId, ...tenantFilter(scope) },
            select: { id: true },
        }),
        productIds.length > 0
            ? prisma.product.findMany({
                  where: { id: { in: productIds }, ...tenantFilter(scope) },
                  select: { id: true },
              })
            : Promise.resolve([]),
    ])

    if (!deal) {
        return NextResponse.json({ error: "Deal no encontrado" }, { status: 404 })
    }

    if (ownedProducts.length !== productIds.length) {
        return NextResponse.json(
            { error: "Uno o más productos seleccionados no existen" },
            { status: 400 }
        )
    }

    const limit = await checkResourceLimit(scope.workspaceId, "quotes")
    if (!limit.allowed) return limitReachedResponse(limit)

    const rate = taxRate ?? 19
    const { subtotal, tax, total } = calculateTotals(items, rate)
    const processedItems = items.map((item) => ({
        ...item,
        total: calculateLineTotal(item.quantity, item.unitPrice),
    }))

    const maxRetries = 3
    for (let attempt = 0; attempt < maxRetries; attempt++) {
        try {
            // Número y cotización se crean en la misma transacción: si la
            // creación falla, la secuencia reservada también se revierte.
            const quote = await prisma.$transaction(async (tx) => {
                const quoteNumber = await nextQuoteNumber(tx, scope)

                return tx.quote.create({
                    data: {
                        userId: scope.userId,
                        workspaceId: scope.workspaceId,
                        dealId,
                        quoteNumber,
                        items: processedItems,
                        subtotal,
                        tax,
                        taxRate: rate,
                        total,
                        validUntil: validUntil ? new Date(`${validUntil}T12:00:00Z`) : null,
                        notes: notes || null,
                    },
                    select: quoteSelect,
                })
            })

            return NextResponse.json(quote, { status: 201 })
        } catch (error) {
            const prismaError = error as { code?: string }
            if (prismaError.code === "P2002" && attempt < maxRetries - 1) {
                continue
            }
            console.error("Error creating quote:", error)
            return NextResponse.json({ error: "Error al crear cotización" }, { status: 500 })
        }
    }

    return NextResponse.json({ error: "Error al crear cotización" }, { status: 500 })
}
