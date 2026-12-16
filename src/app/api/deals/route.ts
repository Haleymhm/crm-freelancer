import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { createDealSchema, dealStageSchema } from "@/lib/validations/deal"
import { isSameOrigin } from "@/lib/http/same-origin"
import { readJsonBody } from "@/lib/http/request"
import { mutationLimiter } from "@/lib/rate-limit"
import { listDeals } from "@/lib/data/deals"
import { resolveTenantScope } from "@/lib/workspaces/context"
import { tenantFilter } from "@/lib/workspaces/scope"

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
        const stageRaw = searchParams.get("stage")
        const stageParsed = stageRaw ? dealStageSchema.safeParse(stageRaw) : null

        const result = await listDeals({
            scope,
            search: searchParams.get("q") ?? searchParams.get("search"),
            stage: stageParsed?.success ? stageParsed.data : undefined,
            cursor: searchParams.get("cursor"),
            limit: searchParams.get("limit"),
        })

        return NextResponse.json(result, { headers: noStoreHeaders })
    } catch (error) {
        console.error("deals_fetch_failed", error)
        return NextResponse.json({ error: "Error al obtener deals" }, { status: 500 })
    }
}

export async function POST(request: NextRequest) {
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

        const parsed = createDealSchema.safeParse(body.data)
        if (!parsed.success) {
            return NextResponse.json(
                { error: "Datos inválidos", details: parsed.error.flatten() },
                { status: 400 }
            )
        }

        let clientId: string | null = null
        if (parsed.data.clientId && parsed.data.clientId !== "none") {
            const ownedClient = await prisma.client.findFirst({
                where: { id: parsed.data.clientId, ...tenantFilter(scope) },
                select: { id: true },
            })
            if (!ownedClient) {
                return NextResponse.json({ error: "Cliente no encontrado" }, { status: 404 })
            }
            clientId = ownedClient.id
        }

        const deal = await prisma.deal.create({
            data: {
                title: parsed.data.title,
                description: parsed.data.description || null,
                value: parsed.data.value,
                stage: parsed.data.stage,
                userId: scope.userId,
                workspaceId: scope.workspaceId,
                clientId,
                expectedCloseDate: parsed.data.expectedCloseDate
                    ? new Date(`${parsed.data.expectedCloseDate}T12:00:00Z`)
                    : null,
                closedAt: parsed.data.stage.startsWith("CERRADO") ? new Date() : null,
            },
            select: {
                id: true,
                title: true,
                description: true,
                value: true,
                stage: true,
                clientId: true,
                expectedCloseDate: true,
                closedAt: true,
                createdAt: true,
            },
        })

        return NextResponse.json(deal, { status: 201 })
    } catch (error) {
        console.error("deal_create_failed", error)
        return NextResponse.json({ error: "Error al crear deal" }, { status: 500 })
    }
}
