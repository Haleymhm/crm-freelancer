import { createHash } from "node:crypto"

/**
 * Normalización de nombres de workspace a un slug seguro para URLs.
 *
 * Reglas:
 * - Se quitan los acentos y se pasa a minúsculas.
 * - Todo lo que no sea alfanumérico se reemplaza por un guion.
 * - No puede empezar ni terminar con guion.
 * - Si el nombre queda vacío, se usa "espacio" como respaldo.
 */

const MAX_SLUG_LENGTH = 40
const FALLBACK_SLUG = "espacio"

/** Sustituye las vocales acentuadas y la eñe por su equivalente ASCII. */
function removeAccents(value: string): string {
    return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
}

/** Normaliza un nombre libre a un slug en minúsculas y sin acentos. */
export function slugifyWorkspaceName(name: string): string {
    const normalized = removeAccents(name)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, MAX_SLUG_LENGTH)
        .replace(/-+$/g, "")

    return normalized || FALLBACK_SLUG
}

/**
 * Calcula el slug definitivo de un workspace.
 *
 * Se añade un sufijo corto derivado del propietario para que dos workspaces
 * con el mismo nombre nunca colisionen. El sufijo es determinista: el mismo
 * propietario siempre produce el mismo slug.
 *
 * Usa MD5 truncado, el mismo algoritmo que aplica el backfill de la migración
 * en SQL, para que runtime y migración generen exactamente el mismo slug.
 */
export function buildWorkspaceSlug(name: string, ownerId: string): string {
    const base = slugifyWorkspaceName(name)
    const suffix = hashSuffix(ownerId)
    return suffix ? `${base}-${suffix}` : base
}

/** Devuelve los primeros 8 caracteres del MD5 del identificador. */
export function hashSuffix(value: string): string {
    return createHash("md5").update(value).digest("hex").slice(0, 8)
}

/** Nombre por defecto del workspace personal de un usuario. */
export function personalWorkspaceName(user: {
    name?: string | null
    email: string
}): string {
    const name = user.name?.trim()
    if (name) return name.slice(0, 80)
    return user.email.split("@")[0]?.slice(0, 80) || "Mi espacio"
}