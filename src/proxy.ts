import { auth } from "@/lib/auth"
import { canStaffCallApi, isAdminPagePath } from "@/lib/navigation/menu"
import { NextResponse } from "next/server"

function buildCsp(nonce: string, requestProtocol: string): string {
    const isProd = process.env.NODE_ENV === "production"
    return [
        "default-src 'self'",
        "base-uri 'self'",
        "frame-ancestors 'none'",
        "object-src 'none'",
        "img-src 'self' data: blob:",
        "font-src 'self' data:",
        "style-src 'self' 'unsafe-inline'",
        isProd
            ? `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'`
            : `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' 'unsafe-eval'`,
        "connect-src 'self'",
        "form-action 'self'",
        ...(isProd && requestProtocol === "https:" ? ["upgrade-insecure-requests"] : []),
    ].join("; ")
}

export default auth((req) => {
    const sessionUser = req.auth?.user as { id?: string; role?: string } | undefined
    const isLoggedIn = Boolean(sessionUser?.id)
    const isStaff = isLoggedIn && sessionUser?.role === "STAFF"
    const { pathname } = req.nextUrl

    // Las APIs del CRM solo están disponibles para usuarios o para una sesión
    // impersonada (que opera como USER). STAFF queda limitado a backoffice y
    // rutas técnicas, sin redirigir a HTML para no romper fetch/JSON.
    if (pathname.startsWith("/api/")) {
        if (isStaff && !canStaffCallApi(pathname)) {
            return NextResponse.json(
                { error: "El rol Staff solo puede usar el backoffice de administración." },
                { status: 403 }
            )
        }
        return NextResponse.next()
    }

    const isAuthPage = pathname === "/login" || pathname === "/registro"
    // Páginas accesibles sin sesión (verificación y recuperación de cuenta).
    const isPublicPage =
        isAuthPage ||
        pathname === "/recuperar" ||
        pathname === "/restablecer" ||
        pathname === "/verificar-email" ||
        pathname === "/reenviar-verificacion"

    // El staff solo tiene funciones de administración: cualquier intento de
    // abrir el CRM o una página de cuenta vuelve al backoffice.
    if (isStaff && !isAdminPagePath(pathname)) {
        return NextResponse.redirect(new URL("/admin", req.url))
    }

    if (!isLoggedIn && !isPublicPage) {
        return NextResponse.redirect(new URL("/login", req.url))
    }

    if (isLoggedIn && isAuthPage) {
        return NextResponse.redirect(new URL("/", req.url))
    }

    const nonce = Buffer.from(crypto.randomUUID()).toString("base64")
    const forwardedProtocol = req.headers
        .get("x-forwarded-proto")
        ?.split(",")[0]
        ?.trim()
    const requestProtocol = forwardedProtocol || req.nextUrl.protocol
    const contentSecurityPolicy = buildCsp(nonce, requestProtocol)
    const requestHeaders = new Headers(req.headers)
    requestHeaders.set("x-nonce", nonce)
    // Next.js parses el nonce de esta cabecera de petición y lo aplica a los
    // scripts que genera. Sin ella, strict-dynamic bloquea los scripts sin
    // nonce y las páginas quedan vacías en producción.
    requestHeaders.set("Content-Security-Policy", contentSecurityPolicy)

    const response = NextResponse.next({
        request: { headers: requestHeaders },
    })
    response.headers.set("Content-Security-Policy", contentSecurityPolicy)
    return response
})

export const config = {
    // Las APIs de auth, admin, health y registro se excluyen del bloqueo de
    // staff; el resto de /api pasa por el proxy para responder 403 a STAFF.
    matcher: [
        "/((?!api/(?:auth|admin|health|registro|webhooks)(?:/|$)|_next/static|_next/image|favicon.ico|login-bg.jpg).*)",
    ],
}
