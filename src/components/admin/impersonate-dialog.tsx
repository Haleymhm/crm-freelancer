"use client"

import { useActionState, useState } from "react"
import { Loader2, UserCog } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import {
    startImpersonationAction,
    type StartImpersonationState,
} from "@/lib/admin/impersonation-actions"

interface ImpersonateDialogProps {
    userId: string
    targetEmail: string
    disabledReason?: string
}

const initialState: StartImpersonationState = {}

export function ImpersonateDialog({
    userId,
    targetEmail,
    disabledReason,
}: ImpersonateDialogProps) {
    const [open, setOpen] = useState(false)
    const [state, formAction, pending] = useActionState(
        startImpersonationAction,
        initialState
    )

    return (
        <>
            <Button
                type="button"
                variant="outline"
                onClick={() => setOpen(true)}
                disabled={Boolean(disabledReason)}
                title={disabledReason}
            >
                <UserCog aria-hidden="true" className="h-4 w-4" />
                Impersonar cuenta
            </Button>

            <Dialog open={open} onOpenChange={setOpen}>
                <DialogContent>
                    <form action={formAction} className="space-y-4">
                        <input type="hidden" name="userId" value={userId} />
                        <DialogHeader>
                            <DialogTitle>Impersonar cuenta</DialogTitle>
                            <DialogDescription>
                                Verás el producto como {targetEmail} durante 30 minutos como
                                máximo. Queda auditado y puedes salir en cualquier momento.
                            </DialogDescription>
                        </DialogHeader>
                        <div className="space-y-2">
                            <Label htmlFor="impersonation-reason">Motivo (obligatorio)</Label>
                            <Textarea
                                id="impersonation-reason"
                                name="reason"
                                required
                                minLength={10}
                                maxLength={300}
                                placeholder="Motivo del soporte, incidente o verificación"
                                aria-describedby="impersonation-reason-help"
                            />
                            <p
                                id="impersonation-reason-help"
                                className="text-xs text-muted-foreground"
                            >
                                Mínimo 10 caracteres. Se guarda en la auditoría.
                            </p>
                        </div>
                        {state.error && (
                            <p role="alert" className="text-sm text-red-600">
                                {state.error}
                            </p>
                        )}
                        <DialogFooter className="gap-2 sm:gap-0">
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => setOpen(false)}
                                disabled={pending}
                            >
                                Cancelar
                            </Button>
                            <Button type="submit" disabled={pending}>
                                {pending && (
                                    <Loader2
                                        aria-hidden="true"
                                        className="h-4 w-4 animate-spin"
                                    />
                                )}
                                Iniciar impersonación
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>
        </>
    )
}
