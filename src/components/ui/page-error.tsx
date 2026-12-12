"use client"

import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { AlertTriangle, RotateCcw } from "lucide-react"

interface PageErrorProps {
    title?: string
    description?: string
    onRetry: () => void
}

export function PageError({
    title = "Ocurrió un error al cargar esta sección",
    description = "No pudimos obtener los datos. Verifica tu conexión e inténtalo nuevamente.",
    onRetry,
}: PageErrorProps) {
    return (
        <Card className="mx-auto mt-8 max-w-lg border-red-200">
            <CardContent className="flex flex-col items-center py-10 text-center">
                <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-red-600">
                    <AlertTriangle aria-hidden="true" className="h-6 w-6" />
                </div>
                <h2 className="text-lg font-semibold">{title}</h2>
                <p className="mt-1.5 text-sm text-muted-foreground">{description}</p>
                <Button type="button" onClick={onRetry} className="mt-5">
                    <RotateCcw className="mr-2 h-4 w-4" />
                    Reintentar
                </Button>
            </CardContent>
        </Card>
    )
}
