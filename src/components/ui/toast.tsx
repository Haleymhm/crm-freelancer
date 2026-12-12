"use client"

import * as React from "react"
import * as ToastPrimitive from "@radix-ui/react-toast"
import { X, CheckCircle2, AlertCircle, Info } from "lucide-react"
import { cn } from "@/lib/utils"

export type ToastVariant = "default" | "success" | "error"

interface ToastMessage {
    id: string
    title: string
    description?: string
    variant: ToastVariant
}

interface ToastInput {
    title: string
    description?: string
    variant?: ToastVariant
}

interface ToastContextValue {
    toast: (input: ToastInput) => void
}

const ToastContext = React.createContext<ToastContextValue | null>(null)

export function useToast(): ToastContextValue {
    const context = React.useContext(ToastContext)
    if (!context) {
        throw new Error("useToast must be used within a ToastProvider")
    }
    return context
}

const variantClasses: Record<ToastVariant, string> = {
    default: "border-border bg-background text-foreground",
    success: "border-emerald-200 bg-emerald-50 text-emerald-950",
    error: "border-red-200 bg-red-50 text-red-950",
}

function ToastIcon({ variant }: { variant: ToastVariant }) {
    if (variant === "success") {
        return <CheckCircle2 aria-hidden="true" className="h-4 w-4 shrink-0 text-emerald-600 mt-0.5" />
    }
    if (variant === "error") {
        return <AlertCircle aria-hidden="true" className="h-4 w-4 shrink-0 text-red-600 mt-0.5" />
    }
    return <Info aria-hidden="true" className="h-4 w-4 shrink-0 text-blue-600 mt-0.5" />
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
    const [toasts, setToasts] = React.useState<ToastMessage[]>([])

    const toast = React.useCallback((input: ToastInput) => {
        const id =
            typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
                ? crypto.randomUUID()
                : `${Date.now()}-${Math.random().toString(36).slice(2)}`

        setToasts((prev) => [
            ...prev.slice(-4),
            {
                id,
                title: input.title,
                description: input.description,
                variant: input.variant ?? "default",
            },
        ])
    }, [])

    const dismiss = React.useCallback((id: string) => {
        setToasts((prev) => prev.filter((item) => item.id !== id))
    }, [])

    const value = React.useMemo(() => ({ toast }), [toast])

    return (
        <ToastContext.Provider value={value}>
            <ToastPrimitive.Provider swipeDirection="right" duration={4000}>
                {children}
                {toasts.map((item) => (
                    <ToastPrimitive.Root
                        key={item.id}
                        open
                        onOpenChange={(open) => {
                            if (!open) dismiss(item.id)
                        }}
                        role={item.variant === "error" ? "alert" : "status"}
                        aria-live={item.variant === "error" ? "assertive" : "polite"}
                        className={cn(
                            "group pointer-events-auto relative flex w-full items-start gap-3 overflow-hidden rounded-lg border p-4 pr-9 shadow-lg transition-all",
                            "data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-80 data-[state=open]:slide-in-from-top-full sm:data-[state=open]:slide-in-from-bottom-full",
                            variantClasses[item.variant]
                        )}
                    >
                        <ToastIcon variant={item.variant} />
                        <div className="flex-1 space-y-1">
                            <ToastPrimitive.Title className="text-sm font-semibold leading-none">
                                {item.title}
                            </ToastPrimitive.Title>
                            {item.description && (
                                <ToastPrimitive.Description className="text-xs opacity-90 leading-relaxed">
                                    {item.description}
                                </ToastPrimitive.Description>
                            )}
                        </div>
                        <ToastPrimitive.Close
                            aria-label="Cerrar notificación"
                            className="absolute right-2 top-2 rounded-md p-1 opacity-60 transition-opacity hover:opacity-100 focus:outline-none focus:ring-2 focus:ring-ring"
                        >
                            <X className="h-4 w-4" />
                        </ToastPrimitive.Close>
                    </ToastPrimitive.Root>
                ))}
                <ToastPrimitive.Viewport className="fixed bottom-0 right-0 z-[100] flex max-h-screen w-full flex-col-reverse gap-2 p-4 sm:max-w-[400px]" />
            </ToastPrimitive.Provider>
        </ToastContext.Provider>
    )
}
