import "server-only"
import { cache } from "react"
import { redirect } from "next/navigation"
import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { isStaffRole } from "@/lib/admin/roles"
import { closeExpiredImpersonations } from "@/lib/admin/impersonation"
import type { UserRole } from "@prisma/client"

export interface StaffContext {
    userId: string
    email: string
    name: string | null
    role: UserRole
}

/**
 * Devuelve el contexto de staff o null. Consulta el rol y la suspensión en la
 * base de datos para que una revocación surta efecto de inmediato.
 */
export async function getStaffSession(): Promise<StaffContext | null> {
    const session = await auth()
    if (!session?.user?.id) return null
    // Una sesión impersonada nunca conserva privilegios de staff.
    if (session.impersonation) return null

    const user = await prisma.user.findUnique({
        where: { id: session.user.id },
        select: { email: true, name: true, role: true, suspendedAt: true },
    })

    if (!user || user.suspendedAt || !isStaffRole(user.role)) return null

    return {
        userId: session.user.id,
        email: user.email,
        name: user.name,
        role: user.role,
    }
}

/**
 * Exige una sesión de staff para renderizar páginas de administración.
 * Un usuario normal es redirigido al dashboard sin revelar el backoffice.
 */
export const requireStaff = cache(async (): Promise<StaffContext> => {
    const staff = await getStaffSession()
    if (staff) {
        // Deja auditadas las impersonaciones que vencieron sin salida manual.
        await closeExpiredImpersonations(staff.userId)
        return staff
    }

    const session = await auth()
    if (!session?.user?.id) redirect("/login")
    redirect("/")
})
