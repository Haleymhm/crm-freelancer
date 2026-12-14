import { logger } from "@/lib/logger"

/**
 * Captura centralizada de errores no controlados de Next.js (R-45).
 * Se registran como JSON estructurado con el request id y la ruta.
 */
export async function onRequestError(
    error: unknown,
    request: { path: string; method: string; headers: Record<string, string | undefined> },
    context: { routerKind: string; routePath: string; routeType: string }
) {
    logger.error("request_error", {
        requestId: request.headers["x-request-id"],
        path: request.path,
        method: request.method,
        routerKind: context.routerKind,
        routePath: context.routePath,
        routeType: context.routeType,
        error,
    })
}
