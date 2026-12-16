import { NextResponse } from "next/server"
import {
    buildLimitReachedPayload,
    type LimitEvaluation,
} from "./entitlements"

export const billingNoStoreHeaders = {
    "Cache-Control": "no-store, max-age=0",
    Vary: "Cookie",
}

/** Respuesta uniforme 402 para cualquier recurso que alcanzó su cuota. */
export function limitReachedResponse(evaluation: LimitEvaluation): NextResponse {
    return NextResponse.json(buildLimitReachedPayload(evaluation), {
        status: 402,
        headers: billingNoStoreHeaders,
    })
}
