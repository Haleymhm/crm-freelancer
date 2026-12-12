import "server-only"
import type { PaginatedResult } from "@/types/crm"

const UUID_REGEX =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function normalizeLimit(
    raw: string | number | null | undefined,
    defaultLimit = 20,
    maxLimit = 100
): number {
    if (raw === null || raw === undefined || raw === "") return defaultLimit
    const parsed = typeof raw === "number" ? raw : Number.parseInt(raw, 10)
    if (!Number.isFinite(parsed) || parsed < 1) return defaultLimit
    return Math.min(parsed, maxLimit)
}

export function normalizeCursor(raw: string | null | undefined): string | undefined {
    if (!raw) return undefined
    const trimmed = raw.trim()
    return UUID_REGEX.test(trimmed) ? trimmed : undefined
}

export function buildPaginatedResult<TRow extends { id: string }, TDto>(
    rows: TRow[],
    limit: number,
    total: number,
    mapFn: (row: TRow) => TDto
): PaginatedResult<TDto> {
    const hasMore = rows.length > limit
    const sliced = hasMore ? rows.slice(0, limit) : rows
    const nextCursor = hasMore ? sliced[sliced.length - 1]?.id ?? null : null

    return {
        items: sliced.map(mapFn),
        nextCursor,
        total,
    }
}
