"use client"

import Link from "next/link"
import { AlertTriangle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { getPlanDefinition } from "@/lib/billing/plans"
import type { LimitReachedPayload } from "@/lib/billing/entitlements"

interface LimitReachedAlertProps {
    payload: LimitReachedPayload
    className?: string
}

/** Aviso uniforme de cuota agotada con el CTA que entrega el servidor (402). */
export function LimitReachedAlert({ payload, className }: LimitReachedAlertProps) {
    return (
        <div
            role="alert"
            data-testid="limit-reached-alert"
            className={`rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm ${className ?? ""}`}
        >
            <div className="flex items-start gap-2">
                <AlertTriangle
                    aria-hidden="true"
                    className="mt-0.5 h-4 w-4 shrink-0 text-destructive"
                />
                <div className="space-y-1">
                    <p className="font-medium text-destructive">
                        Límite del plan alcanzado
                    </p>
                    <p className="text-muted-foreground">{payload.error}</p>
                    <p className="text-xs text-muted-foreground">
                        Uso actual: {payload.used} de {payload.limit} · Plan{" "}
                        {getPlanDefinition(payload.plan).name}
                    </p>
                </div>
            </div>
            <div className="mt-2 pl-6">
                <Button asChild size="sm">
                    <Link href={payload.cta.href}>{payload.cta.label}</Link>
                </Button>
            </div>
        </div>
    )
}
