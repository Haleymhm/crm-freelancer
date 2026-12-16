"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { signOut } from "next-auth/react"
import { Button } from "@/components/ui/button"
import { acceptInvitationAction } from "@/lib/workspaces/invitation-actions"

export function AcceptInvitationButton({ token }: { token: string }) {
    const router = useRouter()
    const [error, setError] = useState("")
    const [pending, startTransition] = useTransition()

    function handleAccept() {
        setError("")
        startTransition(async () => {
            const result = await acceptInvitationAction(token)
            if (!result.ok) {
                setError(result.error ?? "No se pudo aceptar la invitación.")
                return
            }
            router.push("/")
            router.refresh()
        })
    }

    return (
        <div className="space-y-3">
            <Button type="button" className="w-full" onClick={handleAccept} disabled={pending}>
                {pending ? "Aceptando..." : "Aceptar invitación"}
            </Button>
            {error ? (
                <p role="alert" className="text-sm text-red-600">
                    {error}
                </p>
            ) : null}
        </div>
    )
}

export function SignOutAndReturnButton({ callbackUrl }: { callbackUrl: string }) {
    return (
        <Button
            type="button"
            variant="outline"
            className="w-full"
            onClick={() => signOut({ callbackUrl })}
        >
            Cerrar sesión y cambiar de cuenta
        </Button>
    )
}
