"use client"

import { Suspense, useState } from "react"
import { signIn } from "next-auth/react"
import { useRouter, useSearchParams } from "next/navigation"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import Link from "next/link"
import Image from "next/image"
import { loginSchema, LoginFormData } from "@/lib/validations/auth"
import { safeCallbackUrl } from "@/lib/safe-redirect"

function getNotice(params: URLSearchParams): string {
    if (params.get("registered") === "true") {
        return "Cuenta creada. Revisa tu correo para verificar tu cuenta antes de iniciar sesión."
    }
    if (params.get("verified") === "true") {
        return "Correo verificado correctamente. Ya puedes iniciar sesión."
    }
    if (params.get("reset") === "true") {
        return "Contraseña actualizada. Inicia sesión con tu nueva contraseña."
    }
    return ""
}

function LoginContent() {
    const router = useRouter()
    const searchParams = useSearchParams()
    const [error, setError] = useState("")
    const [unverified, setUnverified] = useState(false)
    const [attemptedEmail, setAttemptedEmail] = useState("")
    const [loading, setLoading] = useState(false)

    const notice = getNotice(searchParams)
    const suspended = searchParams.get("suspendida") === "true"
    const callbackUrl = safeCallbackUrl(searchParams.get("callbackUrl"))

    const {
        register,
        handleSubmit,
        formState: { errors },
    } = useForm<LoginFormData>({
        resolver: zodResolver(loginSchema),
        defaultValues: {
            email: "",
            password: "",
        },
    })

    const onSubmit = async (data: LoginFormData) => {
        setError("")
        setUnverified(false)
        setAttemptedEmail(data.email)
        setLoading(true)

        try {
            const result = await signIn("credentials", {
                email: data.email,
                password: data.password,
                redirect: false,
            })

            if (result?.error) {
                if (result.code === "email_not_verified") {
                    setUnverified(true)
                } else {
                    setError("Credenciales incorrectas")
                }
            } else {
                router.push(callbackUrl)
                router.refresh()
            }
        } catch {
            setError("Error al iniciar sesión")
        } finally {
            setLoading(false)
        }
    }

    return (
        <div className="w-full lg:grid lg:grid-cols-2 h-screen">
            {/* Imagen Izquierda */}
            <div className="hidden bg-muted lg:block relative h-full">
                <Image
                    src="/login-bg.jpg"
                    alt="Login Background"
                    fill
                    className="object-cover dark:brightness-[0.2] dark:grayscale"
                    priority
                />
            </div>

            {/* Formulario Derecha */}
            <div className="flex items-center justify-center p-8 bg-background h-full overflow-y-auto">
                <div className="mx-auto w-full max-w-[350px] space-y-6">
                    <div className="space-y-2 text-center">
                        <h1 className="text-3xl font-bold tracking-tight">CRM Freelancer</h1>
                        <p className="text-muted-foreground">
                            Ingresa tus credenciales
                        </p>
                    </div>
                    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
                        <div className="space-y-2 text-left">
                            <Label htmlFor="email">Correo electrónico</Label>
                            <Input
                                id="email"
                                type="email"
                                placeholder="tu@email.com"
                                {...register("email")}
                            />
                            {errors.email && (
                                <span className="text-sm text-red-500">{errors.email.message}</span>
                            )}
                        </div>
                        <div className="space-y-2 text-left">
                            <div className="flex items-center justify-between">
                                <Label htmlFor="password">Contraseña</Label>
                                <Link
                                    href="/recuperar"
                                    className="text-xs text-primary hover:underline"
                                >
                                    ¿Olvidaste tu contraseña?
                                </Link>
                            </div>
                            <Input
                                id="password"
                                type="password"
                                placeholder="••••••••"
                                {...register("password")}
                            />
                            {errors.password && (
                                <span className="text-sm text-red-500">{errors.password.message}</span>
                            )}
                        </div>
                        {notice && (
                            <div
                                role="status"
                                className="rounded-md border border-green-300 bg-green-50 px-3 py-2 text-sm text-green-800"
                            >
                                {notice}
                            </div>
                        )}
                        {suspended && (
                            <div
                                role="alert"
                                className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800"
                            >
                                Tu cuenta está suspendida. Contacta a soporte para revisar el
                                caso.
                            </div>
                        )}
                        {unverified && (
                            <div
                                role="alert"
                                className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900"
                            >
                                <p>Debes verificar tu correo electrónico antes de iniciar sesión.</p>
                                <Link
                                    href={`/reenviar-verificacion?email=${encodeURIComponent(attemptedEmail)}`}
                                    className="mt-1 inline-block font-medium text-primary underline"
                                >
                                    Reenviar correo de verificación
                                </Link>
                            </div>
                        )}
                        {error && (
                            <div className="text-sm text-red-500 text-left">
                                {error}
                            </div>
                        )}
                        <Button type="submit" className="w-full" disabled={loading}>
                            {loading ? "Iniciando sesión..." : "Iniciar Sesión"}
                        </Button>
                    </form>
                    <div className="mt-2 text-center text-sm">
                        <Link
                            href="/reenviar-verificacion"
                            className="text-muted-foreground hover:text-primary hover:underline"
                        >
                            ¿No recibiste el correo de verificación?
                        </Link>
                    </div>
                    <div className="mt-4 text-center text-sm">
                        ¿No tienes una cuenta?{" "}
                        <Link
                            href={
                                callbackUrl === "/"
                                    ? "/registro"
                                    : `/registro?callbackUrl=${encodeURIComponent(callbackUrl)}`
                            }
                            className="text-primary hover:underline"
                        >
                            Regístrate aquí
                        </Link>
                    </div>
                </div>
            </div>
        </div>
    )
}

export default function LoginPage() {
    return (
        <Suspense fallback={null}>
            <LoginContent />
        </Suspense>
    )
}
