import { NextResponse } from "next/server"
import type { WorkspaceServiceFailure } from "./invitations"

export const workspaceNoStoreHeaders = {
    "Cache-Control": "no-store, max-age=0",
    Vary: "Cookie",
}

export function workspaceJsonError(message: string, status: number): NextResponse {
    return NextResponse.json(
        { error: message },
        { status, headers: workspaceNoStoreHeaders }
    )
}

export function serviceFailureResponse(failure: WorkspaceServiceFailure): NextResponse {
    const payload =
        failure.payload && typeof failure.payload === "object"
            ? (failure.payload as Record<string, unknown>)
            : null

    return NextResponse.json(
        { ...(payload ?? {}), error: failure.message, code: failure.code },
        { status: failure.status, headers: workspaceNoStoreHeaders }
    )
}
