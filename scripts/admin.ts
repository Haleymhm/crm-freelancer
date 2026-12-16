import { PrismaClient } from "@prisma/client"

/**
 * Gestión de personal con acceso al backoffice.
 *
 * Uso:
 *   pnpm admin list
 *   pnpm admin promote persona@dominio.cl
 *   pnpm admin demote persona@dominio.cl
 */
const prisma = new PrismaClient()

function normalizeEmail(raw: string | undefined): string {
    return (raw ?? "").trim().toLowerCase()
}

async function listStaff(): Promise<void> {
    const staff = await prisma.user.findMany({
        where: { role: "STAFF" },
        select: { email: true, name: true, lastLoginAt: true, createdAt: true },
        orderBy: { createdAt: "asc" },
    })

    if (staff.length === 0) {
        console.log("No hay usuarios con rol STAFF.")
        return
    }

    console.log(`Usuarios STAFF (${staff.length}):`)
    for (const user of staff) {
        const lastLogin = user.lastLoginAt
            ? user.lastLoginAt.toISOString()
            : "nunca"
        console.log(
            `- ${user.email} (${user.name ?? "sin nombre"}) · último acceso: ${lastLogin}`
        )
    }
}

async function setRole(email: string, role: "STAFF" | "USER"): Promise<void> {
    if (!email) {
        throw new Error("Debes indicar el email del usuario.")
    }

    const user = await prisma.user.findUnique({
        where: { email },
        select: { id: true, email: true, role: true },
    })

    if (!user) {
        throw new Error(`No existe ningún usuario con el email ${email}.`)
    }

    if (user.role === role) {
        console.log(`${user.email} ya tiene el rol ${role}.`)
        return
    }

    await prisma.user.update({
        where: { id: user.id },
        data: { role },
    })

    console.log(`${user.email}: ${user.role} → ${role}.`)
}

async function main(): Promise<void> {
    const [command, emailArg] = process.argv.slice(2)
    const email = normalizeEmail(emailArg)

    switch (command) {
        case "list":
            await listStaff()
            break
        case "promote":
            await setRole(email, "STAFF")
            break
        case "demote":
            await setRole(email, "USER")
            break
        default:
            console.error("Comandos disponibles: list | promote <email> | demote <email>")
            process.exitCode = 1
    }
}

main()
    .catch((error) => {
        console.error(error instanceof Error ? error.message : error)
        process.exitCode = 1
    })
    .finally(async () => {
        await prisma.$disconnect()
    })
