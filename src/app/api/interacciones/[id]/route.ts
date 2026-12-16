import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { isSameOrigin } from "@/lib/http/same-origin"
import { mutationLimiter } from "@/lib/rate-limit"
import { resolveTenantScope } from "@/lib/workspaces/context"
import { tenantFilter } from "@/lib/workspaces/scope"

export async function DELETE(
    request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        if (!isSameOrigin(request)) {
            return NextResponse.json({ error: "Origen no permitido" }, { status: 403 })
        }

        const scope = await resolveTenantScope(await auth())
        if (!scope) {
            return NextResponse.json({ error: "No autorizado" }, { status: 401 })
        }

        const { id } = await params
        const { success } = await mutationLimiter.limit(`interaction:${scope.userId}`)
        if (!success) {
            return NextResponse.json(
                { error: "Demasiadas solicitudes. Intenta más tarde." },
                { status: 429 }
            )
        }

        const deleted = await prisma.interaction.deleteMany({
            where: { id, ...tenantFilter(scope) },
        })

        if (deleted.count === 0) {
            return NextResponse.json({ error: "Interacción no encontrada" }, { status: 404 })
        }

        return NextResponse.json({ success: true })
    } catch (error) {
        console.error("interaction_delete_failed", error)
        return NextResponse.json({ error: "Error al eliminar interacción" }, { status: 500 })
    }
}
