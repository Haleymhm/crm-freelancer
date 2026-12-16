import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { isSameOrigin } from "@/lib/http/same-origin"
import { readJsonBody } from "@/lib/http/request"
import { mutationLimiter } from "@/lib/rate-limit"
import {
    getNextProductCode,
    listProducts,
    productSelect,
    type ProductStatusFilter,
} from "@/lib/data/products"
import { productSchema } from "@/lib/validations/product"
import { netPriceFromInput } from "@/lib/products/pricing"
import { serializeProduct } from "@/lib/data/serializers"
import { resolveTenantScope } from "@/lib/workspaces/context"
import { checkResourceLimit } from "@/lib/usage"
import { limitReachedResponse } from "@/lib/billing/http"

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
        const statusParam = searchParams.get("status")
        const status: ProductStatusFilter =
            statusParam === "ALL" || statusParam === "ARCHIVED" ? statusParam : "ACTIVE"

        const result = await listProducts({
            scope,
            search: searchParams.get("q") ?? searchParams.get("search"),
            status,
            cursor: searchParams.get("cursor"),
            limit: searchParams.get("limit"),
        })

        return NextResponse.json(result, { headers: noStoreHeaders })
    } catch (error) {
        console.error("Error fetching products:", error)
        return NextResponse.json({ error: "Error al obtener productos" }, { status: 500 })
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

        const { success } = await mutationLimiter.limit(`product:${scope.userId}`)
        if (!success) {
            return NextResponse.json(
                { error: "Demasiadas solicitudes. Intenta más tarde." },
                { status: 429 }
            )
        }

        const body = await readJsonBody(request)
        if (!body.ok) return body.response

        const parsed = productSchema.safeParse(body.data)
        if (!parsed.success) {
            return NextResponse.json(
                { error: "Datos inválidos", details: parsed.error.flatten() },
                { status: 400 }
            )
        }

        const limit = await checkResourceLimit(scope.workspaceId, "products")
        if (!limit.allowed) return limitReachedResponse(limit)

        const { code, name, description, unitPrice, taxRate, priceMode, active } = parsed.data
        const finalCode = code || (await getNextProductCode(scope))
        const netPrice = netPriceFromInput(unitPrice, taxRate, priceMode)

        const product = await prisma.product.create({
            data: {
                code: finalCode,
                name,
                description: description || null,
                unitPrice: netPrice,
                taxRate,
                active,
                userId: scope.userId,
                workspaceId: scope.workspaceId,
            },
            select: productSelect,
        })

        return NextResponse.json(serializeProduct(product), {
            status: 201,
            headers: noStoreHeaders,
        })
    } catch (error) {
        const prismaError = error as { code?: string }
        if (prismaError.code === "P2002") {
            return NextResponse.json(
                { error: "Ya existe un producto con ese código" },
                { status: 409 }
            )
        }
        console.error("Error creating product:", error)
        return NextResponse.json({ error: "Error al crear producto" }, { status: 500 })
    }
}
