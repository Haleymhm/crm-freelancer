import { NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { getNextProductCode } from "@/lib/data/products"
import { resolveTenantScope } from "@/lib/workspaces/context"

const noStoreHeaders = {
    "Cache-Control": "no-store, max-age=0",
    Vary: "Cookie",
}

export async function GET() {
    try {
        const scope = await resolveTenantScope(await auth())
        if (!scope) {
            return NextResponse.json({ error: "No autorizado" }, { status: 401 })
        }

        const code = await getNextProductCode(scope)
        return NextResponse.json({ code }, { headers: noStoreHeaders })
    } catch (error) {
        console.error("Error generating product code:", error)
        return NextResponse.json({ error: "Error al generar el código" }, { status: 500 })
    }
}
