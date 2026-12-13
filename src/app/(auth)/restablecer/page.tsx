"use client"

import { Suspense, useState } from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"

function RestablecerContent() {
    const router = useRouter()
    const searchParams = useSearchParams()
    const token = searchParams.get("token") ?? ""

    const [password, setPassword] = useState("")
    const [confirmPassword, setConfirmPassword] = useState("")
    const [loading, setLoading] = useState(false)
    const [error, setError] = useState("")

    const handleSubmit = async (event: React.FormEvent) => {
        event.preventDefault()
        setError("")

        if (password.length < 12) {
            setError("La contraseña debe tener al menos 12 caracteres.")
            return
        }
        if (password !== confirmPassword) {
            setError("Las contraseñas no coinciden.")
            return
        }

        setLoading(true)
        try {
            const response = await fetch("/api/auth/restablecer", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ token, password }),
            })
            const data = await response.json().catch(() => null)

            if (!response.ok) {
                setError(data?.error || "No se pudo restablecer la contraseña.")
                return
            }

            router.push("/login?reset=true")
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
                    <CardTitle>Nueva contraseña</CardTitle>
                    <CardDescription>
                        El enlace es de un solo uso y caduca en una hora.
                    </CardDescription>
                </CardHeader>
                <CardContent>
                    <form onSubmit={handleSubmit} className="space-y-4">
                        {!token && (
                            <p role="alert" className="text-sm text-red-600">
                                El enlace no incluye un token válido.
                            </p>
                        )}
                        <div className="space-y-2">
                            <Label htmlFor="new-password">Contraseña</Label>
                            <Input
                                id="new-password"
                                type="password"
                                required
                                minLength={12}
                                value={password}
                                onChange={(event) => setPassword(event.target.value)}
                                placeholder="Mínimo 12 caracteres"
                            />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="confirm-password">Confirmar contraseña</Label>
                            <Input
                                id="confirm-password"
                                type="password"
                                required
                                minLength={12}
                                value={confirmPassword}
                                onChange={(event) => setConfirmPassword(event.target.value)}
                            />
                        </div>

                        {error && (
                            <p role="alert" className="text-sm text-red-600">
                                {error}
                            </p>
                        )}

                        <Button
                            type="submit"
                            className="w-full"
                            disabled={loading || !token}
                        >
                            {loading ? "Guardando..." : "Cambiar contraseña"}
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

export default function RestablecerPage() {
    return (
        <Suspense fallback={null}>
            <RestablecerContent />
        </Suspense>
    )
}
