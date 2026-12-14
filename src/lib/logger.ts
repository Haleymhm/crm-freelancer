/**
 * Logger estructurado en JSON (una línea por evento). Pensado para que los
 * logs se puedan recolectar y filtrar por campo en producción sin depender de
 * un proveedor externo. No importa `server-only` para poder usarse también en
 * instrumentación y en el runtime edge.
 */

export type LogLevel = "debug" | "info" | "warn" | "error"

export interface LogContext {
    [key: string]: unknown
}

const LEVEL_ORDER: Record<LogLevel, number> = {
    debug: 10,
    info: 20,
    warn: 30,
    error: 40,
}

function currentLevel(): LogLevel {
    const configured = process.env.LOG_LEVEL?.trim().toLowerCase()
    if (configured === "debug" || configured === "info" || configured === "warn" || configured === "error") {
        return configured
    }
    return process.env.NODE_ENV === "production" ? "info" : "debug"
}

function serializeError(error: unknown): unknown {
    if (error instanceof Error) {
        return {
            name: error.name,
            message: error.message,
            stack: process.env.NODE_ENV === "production" ? undefined : error.stack,
        }
    }
    return error
}

function serializeValue(value: unknown): unknown {
    if (value instanceof Error) return serializeError(value)
    if (Array.isArray(value)) return value.map(serializeValue)
    if (value && typeof value === "object") {
        const result: Record<string, unknown> = {}
        for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
            result[key] = serializeValue(entry)
        }
        return result
    }
    return value
}

function write(level: LogLevel, message: string, context: LogContext = {}): void {
    if (LEVEL_ORDER[level] < LEVEL_ORDER[currentLevel()]) return

    let line: string
    try {
        const serialized = serializeValue(context)
        line = JSON.stringify({
            level,
            message,
            timestamp: new Date().toISOString(),
            ...(serialized && typeof serialized === "object" ? serialized : {}),
        })
    } catch {
        line = JSON.stringify({ level, message, timestamp: new Date().toISOString() })
    }

    if (level === "error") {
        console.error(line)
    } else if (level === "warn") {
        console.warn(line)
    } else {
        console.log(line)
    }
}

export const logger = {
    debug: (message: string, context?: LogContext) => write("debug", message, context),
    info: (message: string, context?: LogContext) => write("info", message, context),
    warn: (message: string, context?: LogContext) => write("warn", message, context),
    error: (message: string, context?: LogContext) => write("error", message, context),
}

const REQUEST_ID_PATTERN = /^[a-zA-Z0-9._-]{1,128}$/

/** Reutiliza el request id de un proxy/CDN o genera uno nuevo. */
export function getRequestId(headers?: Headers): string {
    const incoming = headers?.get("x-request-id")?.trim()
    if (incoming && REQUEST_ID_PATTERN.test(incoming)) return incoming
    return crypto.randomUUID()
}
