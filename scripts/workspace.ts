import { PrismaClient } from "@prisma/client"
import { buildWorkspaceSlug, personalWorkspaceName } from "../src/lib/workspaces/slug"
import { initialSubscriptionData } from "../src/lib/billing/entitlements"

/**
 * Gestión de workspaces y backfill.
 *
 * Uso:
 *   pnpm workspace backfill
 *   pnpm workspace verify
 *
 * `backfill` crea el workspace personal (rol OWNER) de los usuarios que aún no
 * pertenecen a ninguno y asocia sus registros de negocio a ese workspace.
 * Es idempotente: se puede ejecutar tantas veces como haga falta.
 *
 * `verify` informa de los registros que siguen sin workspace sin tocar datos.
 */
const prisma = new PrismaClient()

/**
 * Operaciones sobre las tablas de negocio que deben quedar asociadas a un
 * workspace. Cada entrada expone la etiqueta de la tabla (para los informes)
 * y las acciones de contar y asociar. Se escriben de forma explícita para que
 * el tipado de Prisma se mantenga estricto.
 */
const BUSINESS_TABLES = [
    {
        table: "clients",
        count: () => prisma.client.count({ where: { workspaceId: null } }),
        attach: (userId: string, workspaceId: string) =>
            prisma.client.updateMany({
                where: { userId, workspaceId: null },
                data: { workspaceId },
            }),
    },
    {
        table: "deals",
        count: () => prisma.deal.count({ where: { workspaceId: null } }),
        attach: (userId: string, workspaceId: string) =>
            prisma.deal.updateMany({
                where: { userId, workspaceId: null },
                data: { workspaceId },
            }),
    },
    {
        table: "quotes",
        count: () => prisma.quote.count({ where: { workspaceId: null } }),
        attach: (userId: string, workspaceId: string) =>
            prisma.quote.updateMany({
                where: { userId, workspaceId: null },
                data: { workspaceId },
            }),
    },
    {
        table: "products",
        count: () => prisma.product.count({ where: { workspaceId: null } }),
        attach: (userId: string, workspaceId: string) =>
            prisma.product.updateMany({
                where: { userId, workspaceId: null },
                data: { workspaceId },
            }),
    },
    {
        table: "invoices",
        count: () => prisma.invoice.count({ where: { workspaceId: null } }),
        attach: (userId: string, workspaceId: string) =>
            prisma.invoice.updateMany({
                where: { userId, workspaceId: null },
                data: { workspaceId },
            }),
    },
    {
        table: "interactions",
        count: () => prisma.interaction.count({ where: { workspaceId: null } }),
        attach: (userId: string, workspaceId: string) =>
            prisma.interaction.updateMany({
                where: { userId, workspaceId: null },
                data: { workspaceId },
            }),
    },
    {
        table: "reminders",
        count: () => prisma.reminder.count({ where: { workspaceId: null } }),
        attach: (userId: string, workspaceId: string) =>
            prisma.reminder.updateMany({
                where: { userId, workspaceId: null },
                data: { workspaceId },
            }),
    },
    {
        table: "document_sequences",
        count: () => prisma.documentSequence.count({ where: { workspaceId: null } }),
        attach: (userId: string, workspaceId: string) =>
            prisma.documentSequence.updateMany({
                where: { userId, workspaceId: null },
                data: { workspaceId },
            }),
    },
] as const

async function backfill(): Promise<void> {
    const users = await prisma.user.findMany({
        select: {
            id: true,
            name: true,
            email: true,
            memberships: { select: { workspaceId: true } },
        },
        orderBy: { createdAt: "asc" },
    })

    let created = 0
    let attached = 0

    for (const user of users) {
        let workspaceId = user.memberships[0]?.workspaceId

        if (!workspaceId) {
            const name = personalWorkspaceName(user)
            const slug = buildWorkspaceSlug(name, user.id)

            const workspace = await prisma.workspace.create({
                data: {
                    name,
                    slug,
                    subscription: { create: initialSubscriptionData() },
                },
                select: { id: true },
            })

            await prisma.membership.create({
                data: {
                    workspaceId: workspace.id,
                    userId: user.id,
                    role: "OWNER",
                },
            })

            workspaceId = workspace.id
            created += 1
        }

        // Asocia los registros de negocio que aún no tienen workspace.
        for (const entry of BUSINESS_TABLES) {
            const result = await entry.attach(user.id, workspaceId)
            attached += result.count
        }
    }

    console.log(
        `Backfill completado: ${created} workspace(s) creado(s), ${attached} registro(s) asociado(s).`
    )
}

async function verify(): Promise<void> {
    const usersWithoutWorkspace = await prisma.user.count({
        where: { memberships: { none: {} } },
    })

    const orphans: { table: string; pending: number }[] = []
    for (const entry of BUSINESS_TABLES) {
        const pending = await entry.count()
        if (pending > 0) orphans.push({ table: entry.table, pending })
    }

    const workspaces = await prisma.workspace.count()
    const memberships = await prisma.membership.count()

    console.log(`Workspaces: ${workspaces} · Memberships: ${memberships}`)
    console.log(`Usuarios sin workspace: ${usersWithoutWorkspace}`)

    if (orphans.length === 0) {
        console.log("Registros de negocio sin workspace: 0")
        return
    }

    console.log("Registros de negocio sin workspace:")
    for (const orphan of orphans) {
        console.log(`- ${orphan.table}: ${orphan.pending}`)
    }
    console.log("Ejecuta `pnpm workspace backfill` para asociarlos.")
    process.exitCode = 1
}

async function main(): Promise<void> {
    const [command] = process.argv.slice(2)

    switch (command) {
        case "backfill":
            await backfill()
            break
        case "verify":
            await verify()
            break
        default:
            console.error("Comandos disponibles: backfill | verify")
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