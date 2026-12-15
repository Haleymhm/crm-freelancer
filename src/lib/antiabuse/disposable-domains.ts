/**
 * Dominios de correo temporal/desechable bloqueados en el registro. La lista
 * cubre los proveedores más usados; se puede ampliar sin tocar el resto del
 * flujo. No se bloquean subdominios legítimos: solo coincidencias exactas o
 * subdominios del dominio listado.
 */
const DISPOSABLE_DOMAINS: ReadonlySet<string> = new Set([
    "0-mail.com",
    "10minutemail.com",
    "10minutemail.net",
    "20minutemail.com",
    "33mail.com",
    "anonbox.net",
    "burnermail.io",
    "dispostable.com",
    "dropmail.me",
    "emailondeck.com",
    "fakeinbox.com",
    "getairmail.com",
    "getnada.com",
    "guerrillamail.com",
    "guerrillamail.info",
    "guerrillamail.net",
    "guerrillamail.org",
    "guerrillamailblock.com",
    "harakirimail.com",
    "inboxkitten.com",
    "jetable.org",
    "mailcatch.com",
    "maildrop.cc",
    "mailforspam.com",
    "mailinator.com",
    "mailinator.net",
    "mailinator2.com",
    "mailnesia.com",
    "mintemail.com",
    "moakt.com",
    "mohmal.com",
    "mytemp.email",
    "sharklasers.com",
    "spam4.me",
    "spambox.us",
    "spamgourmet.com",
    "tempail.com",
    "tempinbox.com",
    "tempmail.com",
    "tempmail.dev",
    "tempmail.net",
    "tempmailo.com",
    "temp-mail.org",
    "throwawaymail.com",
    "trashmail.com",
    "trashmail.de",
    "yopmail.com",
    "yopmail.fr",
    "yopmail.net",
    "yuurok.com",
])

/** Dominios que el operador puede permitir explícitamente por entorno. */
function getAllowedDomains(): string[] {
    return (process.env.ALLOWED_EMAIL_DOMAINS ?? "")
        .split(",")
        .map((entry) => entry.trim().toLowerCase())
        .filter(Boolean)
}

export function getEmailDomain(email: string): string | null {
    const normalized = email.trim().toLowerCase()
    const at = normalized.lastIndexOf("@")
    if (at <= 0 || at === normalized.length - 1) return null
    return normalized.slice(at + 1)
}

/** Indica si el correo pertenece a un proveedor desechable conocido. */
export function isDisposableEmailDomain(email: string): boolean {
    const domain = getEmailDomain(email)
    if (!domain) return false

    const allowed = getAllowedDomains()
    if (allowed.some((entry) => domain === entry || domain.endsWith(`.${entry}`))) {
        return false
    }

    for (const blocked of DISPOSABLE_DOMAINS) {
        if (domain === blocked || domain.endsWith(`.${blocked}`)) return true
    }
    return false
}

export const DISPOSABLE_DOMAIN_MESSAGE =
    "Usa un correo permanente. Los dominios temporales no están permitidos."
