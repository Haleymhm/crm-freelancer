import "server-only"
import { cache } from "react"
import { redirect } from "next/navigation"
import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { isStaffRole } from "@/lib/admin/roles"
import type { UserRole } from "@prisma/client"

export interface StaffContext {
    userId: string
    email: string
    name: string | null
    role: UserRole
}

/**
 * Exige una sesión de staff para renderizar páginas de administración.
 *
 * Consulta el rol en la base de datos (no en el JWT) para que una revocación
 * de privilegios surta efecto de inmediato. Un usuario normal es redirigido al
 * dashboard sin revelar la existencia del backoffice.
 */
export const requireStaff = cache(async (): Promise<StaffContext> => {
    const session = await auth()
    if (!session?.user?.id) {
        redirect("/login")
    }

    const user = await prisma.user.findUnique({
        where: { id: session.user.id },
        select: { email: true, name: true, role: true },
    })

    if (!user || !isStaffRole(user.role)) {
        redirect("/")
    }

    return {
        userId: session.user.id,
        email: user.email,
        name: user.name,
        role: user.role,
    }
})
