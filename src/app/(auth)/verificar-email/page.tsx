"use client"

import { Suspense, useEffect, useState } from "react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { CheckCircle2, Loader2, XCircle } from "lucide-react"

type Status = "loading" | "success" | "error"

function VerificarEmailContent() {
    const searchParams = useSearchParams()
    const token = searchParams.get("token")

    const [status, setStatus] = useState<Status>(token ? "loading" : "error")
    const [message, setMessage] = useState(
        token ? "Verificando tu correo..." : "El enlace no incluye un token válido."
    )

    useEffect(() => {
        if (!token) return

        let cancelled = false

        fetch("/api/auth/verificar-email", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ token }),
        })
            .then(async (response) => {
                if (cancelled) return
                const data = await response.json().catch(() => null)
                if (response.ok) {
                    setStatus("success")
                    setMessage("Tu correo fue verificado correctamente.")
                } else {
                    setStatus("error")
                    setMessage(data?.error || "El enlace es inválido o ya expiró.")
                }
            })
            .catch(() => {
                if (cancelled) return
                setStatus("error")
                setMessage("No se pudo contactar con el servidor.")
            })

        return () => {
            cancelled = true
        }
    }, [token])

    return (
        <div className="flex min-h-screen items-center justify-center bg-muted/40 p-6">
            <Card className="w-full max-w-md">
                <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                        {status === "loading" && <Loader2 className="h-5 w-5 animate-spin" />}
                        {status === "success" && <CheckCircle2 className="h-5 w-5 text-green-600" />}
                        {status === "error" && <XCircle className="h-5 w-5 text-red-600" />}
                        Verificación de correo
                    </CardTitle>
                    <CardDescription aria-live="polite">{message}</CardDescription>
                </CardHeader>
                <CardContent>
                    {status !== "loading" && (
                        <div className="space-y-3">
                            <Button asChild className="w-full">
                                <Link
                                    href={
                                        status === "success"
                                            ? "/login?verified=true"
                                            : "/login"
                                    }
                                >
                                    Ir al inicio de sesión
                                </Link>
                            </Button>
                            {status === "error" && (
                                <p className="text-center text-sm">
                                    <Link
                                        href="/reenviar-verificacion"
                                        className="text-muted-foreground hover:text-primary hover:underline"
                                    >
                                        Solicitar un nuevo enlace de verificación
                                    </Link>
                                </p>
                            )}
                        </div>
                    )}
                </CardContent>
            </Card>
        </div>
    )
}

export default function VerificarEmailPage() {
    return (
        <Suspense fallback={null}>
            <VerificarEmailContent />
        </Suspense>
    )
}
