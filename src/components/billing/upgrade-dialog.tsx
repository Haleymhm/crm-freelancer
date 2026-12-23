"use client"

import { useState } from "react"
import { ArrowUpRight, Check, Sparkles } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog"
import {
    calculatePlanMonthlyPrice,
    getPlanDefinition,
    type Plan,
} from "@/lib/billing/plans"
import { formatCurrency } from "@/lib/utils"

interface UpgradeDialogProps {
    currentPlan?: Plan
    targetPlan?: Plan
    seats?: number
    triggerLabel?: string
    triggerVariant?: "default" | "outline" | "secondary"
    triggerSize?: "default" | "sm" | "lg"
    triggerClassName?: string
}

export function UpgradeDialog({
    currentPlan,
    targetPlan = "PRO",
    seats = 1,
    triggerLabel,
    triggerVariant = "default",
    triggerSize = "default",
    triggerClassName,
}: UpgradeDialogProps) {
    const [open, setOpen] = useState(false)
    const target = getPlanDefinition(targetPlan)
    const monthlyPrice = calculatePlanMonthlyPrice(targetPlan, seats)

    return (
        <>
            <Button
                type="button"
                variant={triggerVariant}
                size={triggerSize}
                className={triggerClassName}
                onClick={() => setOpen(true)}
            >
                <Sparkles aria-hidden="true" className="h-4 w-4" />
                {triggerLabel ?? `Mejorar a ${target.name}`}
            </Button>

            <Dialog open={open} onOpenChange={setOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Mejorar a {target.name}</DialogTitle>
                        <DialogDescription>
                            El pago en línea llegará en una próxima fase. Por ahora la
                            activación de planes se hace de forma manual.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="space-y-4 text-sm">
                        <div className="rounded-lg border bg-muted/40 p-4">
                            <div className="flex items-baseline justify-between gap-3">
                                <span className="font-medium">Plan {target.name}</span>
                                <span className="text-lg font-bold">
                                    {formatCurrency(target.priceClp)}
                                    <span className="text-sm font-normal text-muted-foreground">
                                        {target.billingUnit === "seat"
                                            ? " / asiento / mes"
                                            : " / mes"}
                                    </span>
                                </span>
                            </div>
                            <p className="mt-1 text-xs text-muted-foreground">
                                Precio en CLP + IVA 19%.
                            </p>
                            {target.billingUnit === "seat" ? (
                                <p className="mt-2 text-xs">
                                    Con {seats} asiento{seats === 1 ? "" : "s"}:{" "}
                                    <span className="font-medium">
                                        {formatCurrency(monthlyPrice)} / mes
                                    </span>
                                </p>
                            ) : null}
                            {currentPlan ? (
                                <p className="mt-3 text-xs text-muted-foreground">
                                    Plan actual: {getPlanDefinition(currentPlan).name}
                                </p>
                            ) : null}
                        </div>

                        <ul className="space-y-2">
                            {target.highlights.map((highlight) => (
                                <li key={highlight} className="flex items-start gap-2">
                                    <Check
                                        aria-hidden="true"
                                        className="mt-0.5 h-4 w-4 shrink-0 text-primary"
                                    />
                                    <span>{highlight}</span>
                                </li>
                            ))}
                        </ul>

                        <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
                            Para activar {target.name}, pide a un administrador o a
                            soporte que asigne el plan a tu workspace. Se aplica de
                            inmediato y sin necesidad de cambiar código.
                        </p>
                    </div>

                    <DialogFooter>
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => setOpen(false)}
                        >
                            <ArrowUpRight aria-hidden="true" className="h-4 w-4" />
                            Entendido
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    )
}
