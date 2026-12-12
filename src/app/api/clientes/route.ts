import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { clientSchema } from "@/lib/validations/client"
import { isSameOrigin } from "@/lib/http/same-origin"
import { clientSelect, listClients } from "@/lib/data/clients"
import type { ClientType } from "@prisma/client"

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
        const typeParam = searchParams.get("type")
        const validTypes: ClientType[] = ["PERSONA", "EMPRESA"]
        const typeFilter =
            typeParam && validTypes.includes(typeParam as ClientType)
                ? (typeParam as ClientType)
                : undefined

        const result = await listClients({
            userId: session.user.id,
            search: searchParams.get("q") ?? searchParams.get("search"),
            type: typeFilter,
            cursor: searchParams.get("cursor"),
            limit: searchParams.get("limit"),
        })

        return NextResponse.json(result, { headers: noStoreHeaders })
    } catch (error) {
        console.error("Error fetching clients:", error)
        return NextResponse.json({ error: "Error al obtener clientes" }, { status: 500 })
    }
}

export async function POST(request: NextRequest) {
    try {
        if (!isSameOrigin(request)) {
            return NextResponse.json({ error: "Origen no permitido" }, { status: 403 })
        }

        const session = await auth()
        if (!session?.user?.id) {
            return NextResponse.json({ error: "No autorizado" }, { status: 401 })
        }

        const parsed = clientSchema.safeParse(await request.json().catch(() => null))
        if (!parsed.success) {
            return NextResponse.json(
                { error: "Datos inválidos", details: parsed.error.flatten() },
                { status: 400 }
            )
        }

        const { type, name, taxId, email, phone, contactName, website, address, notes } = parsed.data

        const client = await prisma.client.create({
            data: {
                type,
                name,
                taxId: taxId || null,
                email: email || null,
                phone: phone || null,
                contactName: type === "EMPRESA" ? contactName || null : null,
                website: website || null,
                address: address || null,
                notes: notes || null,
                userId: session.user.id,
            },
            select: clientSelect,
        })

        return NextResponse.json(client, { status: 201 })
    } catch (error) {
        console.error("Error creating client:", error)
        return NextResponse.json({ error: "Error al crear cliente" }, { status: 500 })
    }
}
