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
    return NextResponse.json(
        { error: failure.message, code: failure.code },
        { status: failure.status, headers: workspaceNoStoreHeaders }
    )
}
