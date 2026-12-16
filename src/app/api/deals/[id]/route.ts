import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { Prisma } from "@prisma/client"
import { updateDealSchema } from "@/lib/validations/deal"
import { isSameOrigin } from "@/lib/http/same-origin"
import { readJsonBody } from "@/lib/http/request"
import { mutationLimiter } from "@/lib/rate-limit"
import { getDealDetail } from "@/lib/data/deals"
import { resolveTenantScope } from "@/lib/workspaces/context"
import { tenantFilter } from "@/lib/workspaces/scope"

const noStoreHeaders = {
    "Cache-Control": "no-store, max-age=0",
    Vary: "Cookie",
}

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
        const deal = await getDealDetail(scope, id)
        if (!deal) {
            return NextResponse.json({ error: "Deal no encontrado" }, { status: 404 })
        }

        return NextResponse.json(deal, { headers: noStoreHeaders })
    } catch (error) {
        console.error("deal_get_failed", error)
        return NextResponse.json({ error: "Error al obtener el deal" }, { status: 500 })
    }
}

export async function PATCH(
    request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    const { id } = await params

    try {
        if (!isSameOrigin(request)) {
            return NextResponse.json({ error: "Origen no permitido" }, { status: 403 })
        }

        const scope = await resolveTenantScope(await auth())
        if (!scope) {
            return NextResponse.json({ error: "No autorizado" }, { status: 401 })
        }

        const { success } = await mutationLimiter.limit(`deal:${scope.userId}`)
        if (!success) {
            return NextResponse.json(
                { error: "Demasiadas solicitudes. Intenta más tarde." },
                { status: 429 }
            )
        }

        const body = await readJsonBody(request)
        if (!body.ok) return body.response

        const parsed = updateDealSchema.safeParse(body.data)
        if (!parsed.success) {
            return NextResponse.json(
                { error: "Datos inválidos", details: parsed.error.flatten() },
                { status: 400 }
            )
        }

        const updateData: Prisma.DealUncheckedUpdateInput = {}
        if (parsed.data.stage !== undefined) {
            updateData.stage = parsed.data.stage
            updateData.closedAt = parsed.data.stage.startsWith("CERRADO") ? new Date() : null
        }
        if (parsed.data.title !== undefined) updateData.title = parsed.data.title
        if (parsed.data.description !== undefined) {
            updateData.description = parsed.data.description || null
        }
        if (parsed.data.value !== undefined) updateData.value = parsed.data.value
        if (parsed.data.expectedCloseDate !== undefined) {
            updateData.expectedCloseDate = parsed.data.expectedCloseDate
                ? new Date(`${parsed.data.expectedCloseDate}T12:00:00Z`)
                : null
        }
        if (parsed.data.clientId !== undefined) {
            if (parsed.data.clientId && parsed.data.clientId !== "none") {
                const ownedClient = await prisma.client.findFirst({
                    where: { id: parsed.data.clientId, ...tenantFilter(scope) },
                    select: { id: true },
                })
                if (!ownedClient) {
                    return NextResponse.json({ error: "Cliente no encontrado" }, { status: 404 })
                }
                updateData.clientId = ownedClient.id
            } else {
                updateData.clientId = null
            }
        }

        await prisma.deal.update({
            where: { id, ...tenantFilter(scope) },
            data: updateData,
        })

        return NextResponse.json({ success: true })
    } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError) {
            if (error.code === "P2025") {
                return NextResponse.json({ error: "Deal no encontrado" }, { status: 404 })
            }
            if (error.code === "P2003") {
                return NextResponse.json({ error: "Referencia inválida" }, { status: 400 })
            }
        }

        console.error("deal_update_failed", {
            dealId: id,
            error,
        })

        return NextResponse.json(
            { error: "No se pudo actualizar la oportunidad" },
            { status: 500 }
        )
    }
}

export async function DELETE(
    request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    const { id } = await params

    try {
        if (!isSameOrigin(request)) {
            return NextResponse.json({ error: "Origen no permitido" }, { status: 403 })
        }

        const scope = await resolveTenantScope(await auth())
        if (!scope) {
            return NextResponse.json({ error: "No autorizado" }, { status: 401 })
        }

        const { success } = await mutationLimiter.limit(`deal:${scope.userId}`)
        if (!success) {
            return NextResponse.json(
                { error: "Demasiadas solicitudes. Intenta más tarde." },
                { status: 429 }
            )
        }

        const deal = await prisma.deal.deleteMany({
            where: { id, ...tenantFilter(scope) },
        })

        if (deal.count === 0) {
            return NextResponse.json({ error: "Deal no encontrado" }, { status: 404 })
        }

        return NextResponse.json({ success: true })
    } catch (error) {
        console.error("deal_delete_failed", {
            dealId: id,
            error,
        })
        return NextResponse.json(
            { error: "Error al eliminar la oportunidad" },
            { status: 500 }
        )
    }
}
