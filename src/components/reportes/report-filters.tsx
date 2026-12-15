"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { FileDown, Filter, RotateCcw } from "lucide-react"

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
        router.push("/reportes")
    }

    const exportQuery = buildQuery(from, to)
    const exportSuffix = exportQuery ? `?${exportQuery}` : ""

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
                    >
                        <FileDown className="mr-2 h-4 w-4" />
                        Deals CSV
                    </a>
                </Button>
                <Button asChild variant="outline">
                    <a
                        href={`/api/reportes/export?type=invoices${exportQuery ? `&${exportQuery}` : ""}`}
                    >
                        <FileDown className="mr-2 h-4 w-4" />
                        Facturas CSV
                    </a>
                </Button>
            </div>
            {error && (
                <p role="alert" className="w-full text-sm text-red-600">
                    {error}
                </p>
            )}
            <p className="w-full text-xs text-muted-foreground">
                El filtro afecta a gráficos y resúmenes. La exportación usa el mismo rango.
                {exportSuffix ? "" : " Sin fechas, se muestran los últimos 6 meses."}
            </p>
        </form>
    )
}
