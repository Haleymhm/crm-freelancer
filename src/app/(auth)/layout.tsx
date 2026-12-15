import { connection } from "next/server"

/**
 * Las páginas públicas de autenticación dependen de JavaScript para sus
 * formularios. Se renderizan dinámicamente para que Next.js pueda adjuntar el
 * nonce CSP a cada script y la CSP con strict-dynamic no bloquee el formulario.
 */
export default async function AuthLayout({
    children,
}: {
    children: React.ReactNode
}) {
    await connection()
    return children
}
