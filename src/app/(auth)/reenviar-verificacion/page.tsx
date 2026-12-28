"use client"

import { Suspense, useState } from "react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"

function ReenviarVerificacionContent() {
    const searchParams = useSearchParams()
    const [email, setEmail] = useState(searchParams.get("email") ?? "")
    const [loading, setLoading] = useState(false)
    const [message, setMessage] = useState("")
    const [error, setError] = useState("")

    const handleSubmit = async (event: React.FormEvent) => {
        event.preventDefault()
        setLoading(true)
        setError("")
        setMessage("")

        try {
            const response = await fetch("/api/auth/reenviar-verificacion", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ email }),
            })
            const data = await response.json().catch(() => null)

            if (!response.ok) {
                setError(data?.error || "No se pudo procesar la solicitud.")
                return
            }

            setMessage(
                data?.emailConfigured === false
                    ? "La solicitud se registró, pero el envío de correo no está configurado en el servidor."
                    : data?.message ||
                          "Si el correo pertenece a una cuenta pendiente, recibirás un nuevo enlace."
            )
        } catch {
            setError("Error de conexión. Intenta nuevamente.")
        } finally {
            setLoading(false)
        }
    }

    return (
        <div className="flex min-h-screen items-center justify-center bg-muted/40 p-6">
            <Card className="w-full max-w-md">
                <CardHeader>
                    <CardTitle>Reenviar verificación de correo</CardTitle>
                    <CardDescription>
                        Te enviaremos un nuevo enlace de un solo uso para verificar tu cuenta.
                    </CardDescription>
                </CardHeader>
                <CardContent>
                    <form onSubmit={handleSubmit} className="space-y-4">
                        <div className="space-y-2">
                            <Label htmlFor="resend-email">Correo electrónico</Label>
                            <Input
                                id="resend-email"
                                type="email"
                                required
                                value={email}
                                onChange={(event) => setEmail(event.target.value)}
                                placeholder="tu@email.com"
                            />
                        </div>

                        {message && (
                            <p
                                role="status"
                                className="rounded-md border border-green-300 bg-green-50 px-3 py-2 text-sm text-green-800"
                            >
                                {message}
                            </p>
                        )}
                        {error && (
                            <p role="alert" className="text-sm text-red-600">
                                {error}
                            </p>
                        )}

                        <Button type="submit" className="w-full" disabled={loading}>
                            {loading ? "Enviando..." : "Reenviar enlace"}
                        </Button>
                    </form>

                    <p className="mt-4 text-center text-sm">
                        <Link href="/login" className="text-primary hover:underline">
                            Volver al inicio de sesión
                        </Link>
                    </p>
                </CardContent>
            </Card>
        </div>
    )
}

export default function ReenviarVerificacionPage() {
    return (
        <Suspense fallback={null}>
            <ReenviarVerificacionContent />
        </Suspense>
    )
}
