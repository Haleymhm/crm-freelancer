import type { NextRequest, NextResponse } from "next/server"

export const DEVICE_COOKIE_NAME = "crm_device"
const DEVICE_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const DEVICE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365

export function isValidDeviceId(value: string | undefined | null): value is string {
    return Boolean(value && DEVICE_ID_PATTERN.test(value))
}

/**
 * Identificador de dispositivo best-effort basado en cookie persistente. Un
 * atacante puede borrarla, así que el límite por dispositivo complementa al de
 * IP, nunca lo sustituye.
 */
export function resolveDeviceId(request: NextRequest): {
    deviceId: string
    isNew: boolean
} {
    const current = request.cookies.get(DEVICE_COOKIE_NAME)?.value
    if (isValidDeviceId(current)) {
        return { deviceId: current, isNew: false }
    }
    return { deviceId: crypto.randomUUID(), isNew: true }
}

export function withDeviceCookie(
    response: NextResponse,
    deviceId: string,
    isNew: boolean
): NextResponse {
    if (isNew) {
        response.cookies.set({
            name: DEVICE_COOKIE_NAME,
            value: deviceId,
            httpOnly: true,
            sameSite: "lax",
            secure: process.env.NODE_ENV === "production",
            path: "/",
            maxAge: DEVICE_COOKIE_MAX_AGE,
        })
    }
    return response
}
