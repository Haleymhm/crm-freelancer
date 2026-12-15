export interface DateRange {
    from: Date | null
    to: Date | null
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

function parseDate(value: string | undefined | null, endOfDay = false): Date | null {
    if (!value || !ISO_DATE.test(value)) return null
    const parsed = new Date(`${value}T${endOfDay ? "23:59:59.999" : "00:00:00.000"}Z`)
    return Number.isNaN(parsed.getTime()) ? null : parsed
}

export function parseDateRange(fromRaw?: string | null, toRaw?: string | null): DateRange {
    let from = parseDate(fromRaw)
    let to = parseDate(toRaw, true)

    if (from && to && from.getTime() > to.getTime()) {
        // Reinterpretar las fechas invertidas: la menor debe quedar como
        // inicio de día y la mayor como fin de día.
        from = parseDate(toRaw)
        to = parseDate(fromRaw, true)
    }

    return { from, to }
}

export function hasRange(range: DateRange): boolean {
    return Boolean(range.from || range.to)
}

export function rangeWhere(range: DateRange): { gte?: Date; lte?: Date } | undefined {
    if (!range.from && !range.to) return undefined
    return {
        ...(range.from ? { gte: range.from } : {}),
        ...(range.to ? { lte: range.to } : {}),
    }
}

export function formatRangeLabel(range: DateRange): string {
    const formatter = new Intl.DateTimeFormat("es-ES", {
        day: "2-digit",
        month: "short",
        year: "numeric",
    })
    if (range.from && range.to) {
        return `${formatter.format(range.from)} — ${formatter.format(range.to)}`
    }
    if (range.from) return `Desde ${formatter.format(range.from)}`
    if (range.to) return `Hasta ${formatter.format(range.to)}`
    return "Últimos 6 meses"
}
