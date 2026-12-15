"use client"

import { useState } from "react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"

export default function RecuperarPage() {
    const [email, setEmail] = useState("")
    const [loading, setLoading] = useState(false)
    const [message, setMessage] = useState("")
    const [error, setError] = useState("")

    const handleSubmit = async (event: React.FormEvent) => {
        event.preventDefault()
        setLoading(true)
        setError("")
        setMessage("")

        try {
            const response = await fetch("/api/auth/solicitar-reset", {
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
                          "Si el correo está registrado, recibirás un enlace para restablecer tu contraseña."
            )
        } catch (err) {
            console.error("Error requesting password reset:", err)
            setError("Error de conexión. Intenta nuevamente.")
        } finally {
            setLoading(false)
        }
    }

    return (
        <div className="flex min-h-screen items-center justify-center bg-muted/40 p-6">
            <Card className="w-full max-w-md">
                <CardHeader>
                    <CardTitle>Recuperar contraseña</CardTitle>
                    <CardDescription>
                        Introduce tu correo y te enviaremos un enlace de un solo uso.
                    </CardDescription>
                </CardHeader>
                <CardContent>
                    <form onSubmit={handleSubmit} className="space-y-4">
                        <div className="space-y-2">
                            <Label htmlFor="recover-email">Correo electrónico</Label>
                            <Input
                                id="recover-email"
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
                            {loading ? "Enviando..." : "Enviar enlace"}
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
