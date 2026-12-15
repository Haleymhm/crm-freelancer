"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Ban, Copy, KeyRound, Loader2, LogOut, MailCheck, RotateCcw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { useToast } from "@/components/ui/toast"

type AdminAction =
    | "SUSPENDER"
    | "REACTIVAR"
    | "REVOCAR_SESIONES"
    | "REENVIAR_VERIFICACION"
    | "GENERAR_RESET"

interface ActionResponse {
    ok?: boolean
    message?: string
    error?: string
    url?: string
}

interface AdminUserActionsProps {
    userId: string
    emailVerified: boolean
    suspended: boolean
    isSelf: boolean
}

export function AdminUserActions({
    userId,
    emailVerified,
    suspended,
    isSelf,
}: AdminUserActionsProps) {
    const router = useRouter()
    const { toast } = useToast()
    const [pending, setPending] = useState<AdminAction | null>(null)
    const [suspendOpen, setSuspendOpen] = useState(false)
    const [reason, setReason] = useState("")
    const [reactivateOpen, setReactivateOpen] = useState(false)
    const [revokeOpen, setRevokeOpen] = useState(false)
    const [resendOpen, setResendOpen] = useState(false)
    const [resetOpen, setResetOpen] = useState(false)
    const [resetUrl, setResetUrl] = useState("")

    async function run(
        action: AdminAction,
        extra?: Record<string, unknown>,
        onSuccess?: (data: ActionResponse) => void
    ): Promise<boolean> {
        setPending(action)
        try {
            const response = await fetch(`/api/admin/usuarios/${userId}/acciones`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ action, ...extra }),
            })
            const data = (await response.json().catch(() => ({}))) as ActionResponse
            if (!response.ok) {
                throw new Error(data.error ?? "No se pudo completar la acción")
            }

            toast({
                title: "Listo",
                description: data.message ?? "Acción completada.",
                variant: "success",
            })
            onSuccess?.(data)
            router.refresh()
            return true
        } catch (error) {
            toast({
                title: "Error",
                description:
                    error instanceof Error ? error.message : "No se pudo completar la acción",
                variant: "error",
            })
            return false
        } finally {
            setPending(null)
        }
    }

    async function copyResetUrl() {
        try {
            await navigator.clipboard.writeText(resetUrl)
            toast({ title: "Enlace copiado", variant: "success" })
        } catch {
            toast({
                title: "No se pudo copiar",
                description: "Selecciona el enlace y cópialo manualmente.",
                variant: "error",
            })
        }
    }

    return (
        <>
            <div className="flex flex-wrap gap-2">
                {suspended ? (
                    <Button
                        type="button"
                        onClick={() => setReactivateOpen(true)}
                        disabled={pending !== null}
                    >
                        <RotateCcw aria-hidden="true" className="h-4 w-4" />
                        Reactivar cuenta
                    </Button>
                ) : (
                    <Button
                        type="button"
                        variant="destructive"
                        onClick={() => setSuspendOpen(true)}
                        disabled={isSelf || pending !== null}
                        title={isSelf ? "No puedes suspender tu propia cuenta" : undefined}
                    >
                        <Ban aria-hidden="true" className="h-4 w-4" />
                        Suspender cuenta
                    </Button>
                )}

                <Button
                    type="button"
                    variant="outline"
                    onClick={() => setRevokeOpen(true)}
                    disabled={isSelf || pending !== null}
                    title={isSelf ? "No puedes revocar tu propia sesión" : undefined}
                >
                    <LogOut aria-hidden="true" className="h-4 w-4" />
                    Revocar sesiones
                </Button>

                <Button
                    type="button"
                    variant="outline"
                    onClick={() => setResendOpen(true)}
                    disabled={emailVerified || pending !== null}
                    title={emailVerified ? "El correo ya está verificado" : undefined}
                >
                    <MailCheck aria-hidden="true" className="h-4 w-4" />
                    Reenviar verificación
                </Button>

                <Button
                    type="button"
                    variant="outline"
                    onClick={() =>
                        run("GENERAR_RESET", undefined, (data) => {
                            if (data.url) {
                                setResetUrl(data.url)
                                setResetOpen(true)
                            }
                        })
                    }
                    disabled={pending !== null}
                >
                    {pending === "GENERAR_RESET" ? (
                        <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
                    ) : (
                        <KeyRound aria-hidden="true" className="h-4 w-4" />
                    )}
                    Generar enlace de restablecimiento
                </Button>
            </div>

            <Dialog open={suspendOpen} onOpenChange={setSuspendOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Suspender cuenta</DialogTitle>
                        <DialogDescription>
                            La cuenta perderá el acceso de inmediato y se revocarán sus
                            sesiones. Podrás reactivarla más adelante.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="space-y-2">
                        <Label htmlFor="suspend-reason">Motivo (opcional)</Label>
                        <Textarea
                            id="suspend-reason"
                            value={reason}
                            maxLength={500}
                            onChange={(event) => setReason(event.target.value)}
                            placeholder="Motivo interno de la suspensión"
                        />
                    </div>
                    <DialogFooter className="gap-2 sm:gap-0">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => setSuspendOpen(false)}
                            disabled={pending !== null}
                        >
                            Cancelar
                        </Button>
                        <Button
                            type="button"
                            variant="destructive"
                            disabled={pending !== null}
                            onClick={async () => {
                                const ok = await run("SUSPENDER", { reason })
                                if (ok) {
                                    setSuspendOpen(false)
                                    setReason("")
                                }
                            }}
                        >
                            Suspender
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <ConfirmDialog
                open={reactivateOpen}
                onOpenChange={setReactivateOpen}
                title="Reactivar cuenta"
                description="La cuenta podrá volver a iniciar sesión con sus credenciales."
                confirmLabel="Reactivar"
                variant="default"
                loading={pending === "REACTIVAR"}
                onConfirm={async () => {
                    const ok = await run("REACTIVAR")
                    if (ok) setReactivateOpen(false)
                }}
            />

            <ConfirmDialog
                open={revokeOpen}
                onOpenChange={setRevokeOpen}
                title="Revocar sesiones"
                description="Se cerrarán todas las sesiones activas de esta cuenta. El usuario deberá iniciar sesión de nuevo."
                confirmLabel="Revocar sesiones"
                loading={pending === "REVOCAR_SESIONES"}
                onConfirm={async () => {
                    const ok = await run("REVOCAR_SESIONES")
                    if (ok) setRevokeOpen(false)
                }}
            />

            <ConfirmDialog
                open={resendOpen}
                onOpenChange={setResendOpen}
                title="Reenviar verificación"
                description="Se enviará un nuevo enlace de verificación al correo de la cuenta."
                confirmLabel="Reenviar"
                variant="default"
                loading={pending === "REENVIAR_VERIFICACION"}
                onConfirm={async () => {
                    const ok = await run("REENVIAR_VERIFICACION")
                    if (ok) setResendOpen(false)
                }}
            />

            <Dialog open={resetOpen} onOpenChange={setResetOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Enlace de restablecimiento</DialogTitle>
                        <DialogDescription>
                            Compártelo por un canal seguro. Caduca en 60 minutos y solo puede
                            usarse una vez.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="flex gap-2">
                        <Input
                            readOnly
                            value={resetUrl}
                            aria-label="Enlace de restablecimiento"
                            onFocus={(event) => event.currentTarget.select()}
                        />
                        <Button type="button" variant="outline" onClick={copyResetUrl}>
                            <Copy aria-hidden="true" className="h-4 w-4" />
                            Copiar
                        </Button>
                    </div>
                </DialogContent>
            </Dialog>
        </>
    )
}
