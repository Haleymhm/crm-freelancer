"use client"

import { useEffect, useState, useTransition } from "react"
import { Loader2, LogOut, ShieldAlert } from "lucide-react"
import { Button } from "@/components/ui/button"
import { stopImpersonationAction } from "@/lib/admin/impersonation-actions"
import type { ImpersonationSessionInfo } from "@/types/next-auth"

function formatRemaining(ms: number): string {
    const total = Math.max(0, Math.floor(ms / 1000))
    const minutes = Math.floor(total / 60)
    const seconds = total % 60
    return `${minutes}:${seconds.toString().padStart(2, "0")}`
}

/** Banner fijo que recuerda al staff que está viendo el producto como otra cuenta. */
export function ImpersonationBanner({
    impersonation,
}: {
    impersonation: ImpersonationSessionInfo
}) {
    const initialRemaining = impersonation.expiresAt - impersonation.startedAt
    const [remaining, setRemaining] = useState(initialRemaining)
    const [pending, startTransition] = useTransition()

    useEffect(() => {
        const tick = () =>
            setRemaining(Math.max(0, impersonation.expiresAt - Date.now()))
        tick()
        const timer = window.setInterval(tick, 1000)
        return () => window.clearInterval(timer)
    }, [impersonation.expiresAt])

    const expired = remaining <= 0
    const displayName = impersonation.targetName?.trim() || impersonation.targetEmail

    return (
        <div
            role="status"
            aria-live="polite"
            className="z-40 flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-amber-300 bg-amber-100 px-4 py-2 text-amber-950 sm:px-6"
        >
            <span className="flex items-center gap-2 text-sm font-semibold">
                <ShieldAlert aria-hidden="true" className="h-4 w-4 shrink-0" />
                Viendo como {displayName}
            </span>
            <span className="text-xs text-amber-900">
                {impersonation.targetEmail} · Motivo: {impersonation.reason}
            </span>
            <span className="rounded-full bg-amber-200 px-2 py-0.5 text-xs font-medium tabular-nums">
                {expired ? "Expirada" : `Expira en ${formatRemaining(remaining)}`}
            </span>
            <div className="ml-auto">
                <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="border-amber-400 bg-amber-50 text-amber-950 hover:bg-amber-200"
                    disabled={pending}
                    onClick={() =>
                        startTransition(async () => {
                            await stopImpersonationAction()
                        })
                    }
                >
                    {pending ? (
                        <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
                    ) : (
                        <LogOut aria-hidden="true" className="h-4 w-4" />
                    )}
                    Salir de la impersonación
                </Button>
            </div>
        </div>
    )
}
