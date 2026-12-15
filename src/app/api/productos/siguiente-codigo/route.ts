import { NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { getNextProductCode } from "@/lib/data/products"

const noStoreHeaders = {
    "Cache-Control": "no-store, max-age=0",
    Vary: "Cookie",
}

export async function GET() {
    try {
        const session = await auth()
        if (!session?.user?.id) {
            return NextResponse.json({ error: "No autorizado" }, { status: 401 })
        }

        const code = await getNextProductCode(session.user.id)
        return NextResponse.json({ code }, { headers: noStoreHeaders })
    } catch (error) {
        console.error("Error generating product code:", error)
        return NextResponse.json({ error: "Error al generar el código" }, { status: 500 })
    }
}
