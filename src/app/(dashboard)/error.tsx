"use client"

import { useEffect } from "react"
import { PageError } from "@/components/ui/page-error"

export default function DashboardError({
    error,
    reset,
}: {
    error: Error & { digest?: string }
    reset: () => void
}) {
    useEffect(() => {
        console.error("dashboard_route_error", error)
    }, [error])

    return <PageError onRetry={reset} />
}
