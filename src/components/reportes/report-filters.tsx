"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { FileDown, Filter, RotateCcw } from "lucide-react"
import { LimitReachedAlert } from "@/components/billing/limit-reached-alert"
import { parseLimitReached } from "@/lib/billing/limit-reached"
import type { LimitReachedPayload } from "@/lib/billing/entitlements"

interface ReportFiltersProps {
    initialFrom: string
    initialTo: string
}

function buildQuery(from: string, to: string): string {
    const sp = new URLSearchParams()
    if (from) sp.set("from", from)
    if (to) sp.set("to", to)
    return sp.toString()
}

export function ReportFilters({ initialFrom, initialTo }: ReportFiltersProps) {
    const router = useRouter()
    const [from, setFrom] = useState(initialFrom)
    const [to, setTo] = useState(initialTo)
    const [error, setError] = useState("")
    const [exportError, setExportError] = useState<string | null>(null)
    const [exportLimit, setExportLimit] = useState<LimitReachedPayload | null>(null)
    const [exporting, setExporting] = useState<"deals" | "invoices" | null>(null)

    const handleSubmit = (event: React.FormEvent) => {
        event.preventDefault()
        if (from && to && from > to) {
            setError("La fecha inicial no puede ser posterior a la final.")
            return
        }
        setError("")
        const query = buildQuery(from, to)
        router.push(query ? `/reportes?${query}` : "/reportes")
    }

    const handleClear = () => {
        setFrom("")
        setTo("")
        setError("")
        setExportError(null)
        setExportLimit(null)
        router.push("/reportes")
    }

    const exportQuery = buildQuery(from, to)
    const exportSuffix = exportQuery ? `?${exportQuery}` : ""

    const handleExport = async (
        type: "deals" | "invoices",
        event: React.MouseEvent<HTMLAnchorElement>
    ) => {
        event.preventDefault()
        if (exporting) return
        setExporting(type)
        setExportError(null)
        setExportLimit(null)
        try {
            const response = await fetch(
                `/api/reportes/export?type=${type}${exportQuery ? `&${exportQuery}` : ""}`,
                { cache: "no-store" }
            )
            if (!response.ok) {
                const body = await response.json().catch(() => null)
                const limit = parseLimitReached(body)
                if (limit) {
                    setExportLimit(limit)
                    return
                }
                setExportError(
                    (body as { error?: string } | null)?.error ??
                        "No se pudo generar el CSV."
                )
                return
            }
            const blob = await response.blob()
            const disposition = response.headers.get("Content-Disposition") ?? ""
            const filenameMatch = /filename="([^"]+)"/.exec(disposition)
            const filename = filenameMatch?.[1] ?? `${type}.csv`
            const url = URL.createObjectURL(blob)
            const anchor = document.createElement("a")
            anchor.href = url
            anchor.download = filename
            document.body.appendChild(anchor)
            anchor.click()
            anchor.remove()
            URL.revokeObjectURL(url)
        } catch (exception) {
            console.error("Error exporting CSV:", exception)
            setExportError("Error de conexión al exportar el CSV.")
        } finally {
            setExporting(null)
        }
    }

    return (
        <form
            onSubmit={handleSubmit}
            className="flex flex-col gap-4 rounded-lg border bg-card p-4 sm:flex-row sm:flex-wrap sm:items-end"
        >
            <div className="space-y-1.5">
                <Label htmlFor="report-from">Desde</Label>
                <Input
                    id="report-from"
                    type="date"
                    value={from}
                    onChange={(event) => setFrom(event.target.value)}
                    className="sm:w-44"
                />
            </div>
            <div className="space-y-1.5">
                <Label htmlFor="report-to">Hasta</Label>
                <Input
                    id="report-to"
                    type="date"
                    value={to}
                    onChange={(event) => setTo(event.target.value)}
                    className="sm:w-44"
                />
            </div>
            <div className="flex flex-wrap gap-2 sm:ml-auto">
                <Button type="submit">
                    <Filter className="mr-2 h-4 w-4" />
                    Filtrar
                </Button>
                <Button type="button" variant="outline" onClick={handleClear}>
                    <RotateCcw className="mr-2 h-4 w-4" />
                    Limpiar
                </Button>
                <Button asChild variant="outline">
                    <a
                        href={`/api/reportes/export?type=deals${exportQuery ? `&${exportQuery}` : ""}`}
                        aria-disabled={exporting !== null}
                        onClick={(event) => handleExport("deals", event)}
                    >
                        <FileDown className="mr-2 h-4 w-4" />
                        {exporting === "deals" ? "Exportando..." : "Deals CSV"}
                    </a>
                </Button>
                <Button asChild variant="outline">
                    <a
                        href={`/api/reportes/export?type=invoices${exportQuery ? `&${exportQuery}` : ""}`}
                        aria-disabled={exporting !== null}
                        onClick={(event) => handleExport("invoices", event)}
                    >
                        <FileDown className="mr-2 h-4 w-4" />
                        {exporting === "invoices" ? "Exportando..." : "Facturas CSV"}
                    </a>
                </Button>
            </div>
            {error && (
                <p role="alert" className="w-full text-sm text-red-600">
                    {error}
                </p>
            )}
            {exportLimit ? (
                <div className="w-full">
                    <LimitReachedAlert payload={exportLimit} />
                </div>
            ) : null}
            {exportError && (
                <p role="alert" className="w-full text-sm text-red-600">
                    {exportError}
                </p>
            )}
            <p className="w-full text-xs text-muted-foreground">
                El filtro afecta a gráficos y resúmenes. La exportación usa el mismo rango.
                {exportSuffix ? "" : " Sin fechas, se muestran los últimos 6 meses."}
            </p>
        </form>
    )
}
