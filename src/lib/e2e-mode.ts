/**
 * Activa únicamente el modo de pruebas E2E. La combinación de dos variables
 * evita que una configuración de producción isolate por error el transporte
 * de correo o los límites de inicio de sesión.
 */
export function isE2eMode(): boolean {
    return process.env.E2E === "true" && process.env.EMAIL_TRANSPORT === "mock"
}
