import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { isSameOrigin } from "@/lib/http/same-origin"
import { readJsonBody } from "@/lib/http/request"
import { mutationLimiter } from "@/lib/rate-limit"
import { productSelect } from "@/lib/data/products"
import { serializeProduct } from "@/lib/data/serializers"
import { updateProductSchema } from "@/lib/validations/product"
import { netPriceFromInput } from "@/lib/products/pricing"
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
        const product = await prisma.product.findFirst({
            where: { id, ...tenantFilter(scope) },
            select: productSelect,
        })

        if (!product) {
            return NextResponse.json({ error: "Producto no encontrado" }, { status: 404 })
        }

        return NextResponse.json(serializeProduct(product), { headers: noStoreHeaders })
    } catch (error) {
        console.error("Error fetching product:", error)
        return NextResponse.json({ error: "Error al obtener producto" }, { status: 500 })
    }
}

export async function PUT(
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
        const { success } = await mutationLimiter.limit(`product:${scope.userId}`)
        if (!success) {
            return NextResponse.json(
                { error: "Demasiadas solicitudes. Intenta más tarde." },
                { status: 429 }
            )
        }

        const body = await readJsonBody(request)
        if (!body.ok) return body.response

        const parsed = updateProductSchema.safeParse(body.data)
        if (!parsed.success) {
            return NextResponse.json(
                { error: "Datos inválidos", details: parsed.error.flatten() },
                { status: 400 }
            )
        }

        const existing = await prisma.product.findFirst({
            where: { id, ...tenantFilter(scope) },
            select: productSelect,
        })
        if (!existing) {
            return NextResponse.json({ error: "Producto no encontrado" }, { status: 404 })
        }

        const { code, name, description, unitPrice, taxRate, priceMode, active } = parsed.data
        const effectiveTaxRate = taxRate ?? Number(existing.taxRate)
        const effectiveUnitPrice =
            unitPrice === undefined
                ? Number(existing.unitPrice)
                : netPriceFromInput(unitPrice, effectiveTaxRate, priceMode ?? "NET")

        const product = await prisma.product.update({
            where: { id },
            data: {
                ...(code && { code }),
                ...(name !== undefined && { name }),
                ...(description !== undefined && { description: description || null }),
                unitPrice: effectiveUnitPrice,
                taxRate: effectiveTaxRate,
                ...(active !== undefined && { active }),
            },
            select: productSelect,
        })

        return NextResponse.json(serializeProduct(product), { headers: noStoreHeaders })
    } catch (error) {
        const prismaError = error as { code?: string }
        if (prismaError.code === "P2002") {
            return NextResponse.json(
                { error: "Ya existe un producto con ese código" },
                { status: 409 }
            )
        }
        console.error("Error updating product:", error)
        return NextResponse.json({ error: "Error al actualizar producto" }, { status: 500 })
    }
}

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
        const { success } = await mutationLimiter.limit(`product:${scope.userId}`)
        if (!success) {
            return NextResponse.json(
                { error: "Demasiadas solicitudes. Intenta más tarde." },
                { status: 429 }
            )
        }

        const existing = await prisma.product.findFirst({
            where: { id, ...tenantFilter(scope) },
            select: { id: true },
        })
        if (!existing) {
            return NextResponse.json({ error: "Producto no encontrado" }, { status: 404 })
        }

        await prisma.product.updateMany({
            where: { id, ...tenantFilter(scope) },
            data: { active: false },
        })

        return NextResponse.json(
            { success: true, message: "Producto archivado" },
            { headers: noStoreHeaders }
        )
    } catch (error) {
        console.error("Error archiving product:", error)
        return NextResponse.json({ error: "Error al archivar producto" }, { status: 500 })
    }
}
