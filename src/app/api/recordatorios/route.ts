import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { createReminderSchema } from "@/lib/validations/reminder"
import { isSameOrigin } from "@/lib/http/same-origin"
import { readJsonBody } from "@/lib/http/request"
import { mutationLimiter } from "@/lib/rate-limit"
import { listReminders, reminderSelect } from "@/lib/data/reminders"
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
        const completedParam = searchParams.get("completed")
        const completed =
            completedParam === "true" ? true : completedParam === "false" ? false : null

        const result = await listReminders({
            scope,
            dealId: searchParams.get("dealId"),
            completed,
            cursor: searchParams.get("cursor"),
            limit: searchParams.get("limit"),
        })

        return NextResponse.json(result, { headers: noStoreHeaders })
    } catch (error) {
        console.error("reminders_fetch_failed", error)
        return NextResponse.json({ error: "Error al obtener recordatorios" }, { status: 500 })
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

        const { success } = await mutationLimiter.limit(`reminder:${scope.userId}`)
        if (!success) {
            return NextResponse.json(
                { error: "Demasiadas solicitudes. Intenta más tarde." },
                { status: 429 }
            )
        }

        const bodyResult = await readJsonBody(request)
        if (!bodyResult.ok) return bodyResult.response

        const parsed = createReminderSchema.safeParse(bodyResult.data)
        if (!parsed.success) {
            return NextResponse.json(
                { error: "Datos inválidos", details: parsed.error.flatten() },
                { status: 400 }
            )
        }

        const { dealId, message, dueDate, completed } = parsed.data

        const deal = await prisma.deal.findFirst({
            where: { id: dealId, ...tenantFilter(scope) },
            select: { id: true },
        })
        if (!deal) {
            return NextResponse.json({ error: "Deal no encontrado" }, { status: 404 })
        }

        const reminder = await prisma.reminder.create({
            data: {
                dealId: deal.id,
                userId: scope.userId,
                workspaceId: scope.workspaceId,
                message,
                dueDate: new Date(dueDate),
                completed: Boolean(completed),
                completedAt: completed ? new Date() : null,
            },
            select: reminderSelect,
        })

        return NextResponse.json(reminder, { status: 201 })
    } catch (error) {
        console.error("reminder_create_failed", error)
        return NextResponse.json({ error: "Error al crear recordatorio" }, { status: 500 })
    }
}
