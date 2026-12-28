import "server-only"
import { lookup } from "node:dns/promises"
import { isIP } from "node:net"

/**
 * Reglas de seguridad para el SMTP genérico configurable por un workspace:
 * solo hosts públicos, puertos permitidos y sin credenciales embebidas.
 */

export const ALLOWED_SMTP_PORTS = [25, 465, 587, 2525] as const

export function isAllowedSmtpPort(port: number): boolean {
    return (ALLOWED_SMTP_PORTS as readonly number[]).includes(port)
}

function parseIpv4(ip: string): number[] | null {
    const parts = ip.split(".")
    if (parts.length !== 4) return null
    const octets: number[] = []
    for (const part of parts) {
        if (!/^\d{1,3}$/.test(part)) return null
        const value = Number(part)
        if (value < 0 || value > 255) return null
        octets.push(value)
    }
    return octets
}

function isPrivateIpv4(octets: number[]): boolean {
    const [a, b, c] = octets
    if (a === 0) return true // "this network"
    if (a === 10) return true // private
    if (a === 100 && b >= 64 && b <= 127) return true // CGNAT
    if (a === 127) return true // loopback
    if (a === 169 && b === 254) return true // link-local / metadata
    if (a === 172 && b >= 16 && b <= 31) return true // private
    if (a === 192 && b === 0 && c === 0) return true // reserved
    if (a === 192 && b === 0 && c === 2) return true // documentation
    if (a === 192 && b === 88 && c === 99) return true // 6to4 relay
    if (a === 192 && b === 168) return true // private
    if (a === 198 && (b === 18 || b === 19)) return true // benchmarking
    if (a === 198 && b === 51 && c === 100) return true // documentation
    if (a === 203 && b === 0 && c === 113) return true // documentation
    if (a >= 224) return true // multicast, reserved, broadcast
    return false
}

function expandIpv6(ip: string): number[] | null {
    const lower = ip.toLowerCase()
    if (lower.includes("%")) return null // zone id no permitido
    const halves = lower.split("::")
    if (halves.length > 2) return null

    const parseGroup = (group: string): number | null => {
        if (!/^[0-9a-f]{1,4}$/.test(group)) return null
        return parseInt(group, 16)
    }

    const left = halves[0] ? halves[0].split(":") : []
    const right = halves.length === 2 && halves[1] ? halves[1].split(":") : []

    const leftGroups: number[] = []
    for (const group of left) {
        const parsed = parseGroup(group)
        if (parsed === null) return null
        leftGroups.push(parsed)
    }
    const rightGroups: number[] = []
    for (const group of right) {
        const parsed = parseGroup(group)
        if (parsed === null) return null
        rightGroups.push(parsed)
    }

    if (halves.length === 1 && leftGroups.length !== 8) return null
    if (halves.length === 2 && leftGroups.length + rightGroups.length > 7) return null
    const missing = 8 - leftGroups.length - rightGroups.length
    return [
        ...leftGroups,
        ...new Array(missing).fill(0),
        ...rightGroups,
    ]
}

function isPrivateIpv6(groups: number[]): boolean {
    const [g0, g1, g2, g3, g4, g5, g6, g7] = groups
    const allZeroPrefix = g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0

    if (groups.every((group) => group === 0)) return true // ::
    if (allZeroPrefix && g6 === 0 && g7 === 1) return true // ::1 loopback
    // IPv4-mapped / compatible (::ffff:a.b.c.d, ::a.b.c.d)
    if (allZeroPrefix && (g6 === 0xffff || (g6 === 0 && g7 > 1))) {
        const octets = [g6 >> 8, g6 & 0xff, g7 >> 8, g7 & 0xff]
        if (g6 === 0xffff) return isPrivateIpv4(octets)
        return true // direcciones IPv4-compatibles reservadas
    }
    if ((g0 & 0xfe00) === 0xfc00) return true // fc00::/7 unique local
    if ((g0 & 0xffc0) === 0xfe80) return true // fe80::/10 link-local
    if ((g0 & 0xff00) === 0xff00) return true // ff00::/8 multicast
    if (g0 === 0x2001 && g1 === 0x0db8) return true // documentation
    if (g0 === 0x2001 && g1 === 0x0010) return true // ORCHID
    if (g0 === 0x0100 && g1 === 0 && g2 === 0 && g3 === 0) return true // discard
    // NAT64 64:ff9b::/96
    if (g0 === 0x0064 && g1 === 0xff9b && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0) {
        return isPrivateIpv4([g6 >> 8, g6 & 0xff, g7 >> 8, g7 & 0xff])
    }
    return false
}

/** Indica si una IP es privada, reservada, loopback, multicast o link-local. */
export function isPrivateOrReservedIp(ip: string): boolean {
    const family = isIP(ip)
    if (family === 4) {
        const octets = parseIpv4(ip)
        return octets ? isPrivateIpv4(octets) : true
    }
    if (family === 6) {
        const groups = expandIpv6(ip)
        return groups ? isPrivateIpv6(groups) : true
    }
    return true
}

/**
 * Valida la sintaxis del host SMTP: solo hostname o IP literal, sin esquema,
 * ruta, credenciales ni espacios.
 */
export function isValidSmtpHostSyntax(host: string): boolean {
    const value = host.trim()
    if (!value || value.length > 253) return false
    if (/[\s/@\\?#]/.test(value)) return false
    if (value.startsWith("[") || value.endsWith("]")) return false
    if (value.includes("..")) return false

    const literalFamily = isIP(value)
    if (literalFamily === 4 || literalFamily === 6) return true

    const labels = value.split(".")
    if (labels.length < 2) return false
    return labels.every(
        (label) =>
            label.length >= 1 &&
            label.length <= 63 &&
            /^[a-zA-Z0-9](?:[a-zA-Z0-9-]*[a-zA-Z0-9])?$/.test(label)
    )
}

export class SmtpHostValidationError extends Error {
    constructor(message: string) {
        super(message)
        this.name = "SmtpHostValidationError"
    }
}

/**
 * Resuelve el host con DNS y exige que TODAS las direcciones A/AAAA sean
 * públicas. Se llama en cada conexión para mitigar DNS rebinding; el caller
 * debe conectar a una de las IPs devueltas en lugar de volver a resolver.
 */
export async function resolvePublicSmtpHost(
    host: string
): Promise<{ hostname: string; addresses: string[] }> {
    const hostname = host.trim().toLowerCase()
    if (!isValidSmtpHostSyntax(hostname)) {
        throw new SmtpHostValidationError("El servidor SMTP no es válido.")
    }
    if (hostname === "localhost" || hostname.endsWith(".localhost")) {
        throw new SmtpHostValidationError(
            "El servidor SMTP debe ser un host público."
        )
    }

    const literalFamily = isIP(hostname)
    if (literalFamily) {
        if (isPrivateOrReservedIp(hostname)) {
            throw new SmtpHostValidationError(
                "El servidor SMTP debe ser un host público."
            )
        }
        return { hostname, addresses: [hostname] }
    }

    let records: { address: string; family: number }[]
    try {
        records = await lookup(hostname, { all: true, verbatim: true })
    } catch {
        throw new SmtpHostValidationError(
            "No se pudo resolver el servidor SMTP."
        )
    }
    const addresses = records.map((record) => record.address)
    if (addresses.length === 0) {
        throw new SmtpHostValidationError(
            "No se pudo resolver el servidor SMTP."
        )
    }
    if (addresses.some((address) => isPrivateOrReservedIp(address))) {
        throw new SmtpHostValidationError(
            "El servidor SMTP debe ser un host público."
        )
    }
    return { hostname, addresses }
}
