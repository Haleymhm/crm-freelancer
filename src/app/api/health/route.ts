import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { getRequestId, logger } from "@/lib/logger"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const noStoreHeaders = {
    "Cache-Control": "no-store, max-age=0",
}

/**
 * Healthcheck público para balanceadores y monitoreo.
 * Comprueba la conexión a la base de datos con una consulta mínima y no
 * expone detalles internos del error.
 */
export async function GET(request: Request) {
    const requestId = getRequestId(request.headers)
    const startedAt = Date.now()

    try {
        await prisma.$queryRaw`SELECT 1`
        const latencyMs = Date.now() - startedAt

        logger.info("health_check_ok", { requestId, latencyMs })

        return NextResponse.json(
            {
                status: "ok",
                database: "up",
                latencyMs,
                uptimeSeconds: Math.round(process.uptime()),
                timestamp: new Date().toISOString(),
            },
            { headers: { ...noStoreHeaders, "x-request-id": requestId } }
        )
    } catch (error) {
        const latencyMs = Date.now() - startedAt
        logger.error("health_check_failed", { requestId, latencyMs, error })

        return NextResponse.json(
            {
                status: "degraded",
                database: "down",
                latencyMs,
                timestamp: new Date().toISOString(),
            },
            { status: 503, headers: { ...noStoreHeaders, "x-request-id": requestId } }
        )
    }
}
