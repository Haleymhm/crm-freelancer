"use client"

import { Button } from "@/components/ui/button"
import { ChevronLeft, ChevronRight, ChevronsLeft } from "lucide-react"

interface PaginationControlsProps {
    total: number
    itemCount: number
    hasNext: boolean
    hasPrev: boolean
    onNext: () => void
    onPrev: () => void
    onFirst?: () => void
    loading?: boolean
}

export function PaginationControls({
    total,
    itemCount,
    hasNext,
    hasPrev,
    onNext,
    onPrev,
    onFirst,
    loading = false,
}: PaginationControlsProps) {
    if (total === 0) return null

    return (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4 text-sm text-muted-foreground">
            <p className="tabular-nums">
                Mostrando <span className="font-medium text-foreground">{itemCount}</span> de{" "}
                <span className="font-medium text-foreground">{total}</span>{" "}
                {total === 1 ? "registro" : "registros"}
            </p>
            <div className="flex items-center gap-2">
                {onFirst && hasPrev && (
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={onFirst}
                        disabled={loading}
                        aria-label="Volver a la primera página"
                    >
                        <ChevronsLeft className="h-4 w-4" />
                    </Button>
                )}
                <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={onPrev}
                    disabled={!hasPrev || loading}
                >
                    <ChevronLeft className="mr-1 h-4 w-4" />
                    Anterior
                </Button>
                <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={onNext}
                    disabled={!hasNext || loading}
                >
                    Siguiente
                    <ChevronRight className="ml-1 h-4 w-4" />
                </Button>
            </div>
        </div>
    )
}
