import { PrismaClient } from "@prisma/client"
import { buildWorkspaceSlug, personalWorkspaceName } from "../src/lib/workspaces/slug"
import {
    getPlanDefinition,
    isPlan,
} from "../src/lib/billing/plans"
import {
    manualSubscriptionData,
    resolveEffectivePlan,
    trialDaysLeft,
} from "../src/lib/billing/entitlements"

/**
 * Gestión manual de planes por CLI (asignación de primeros clientes).
 *
 * Uso:
 *   pnpm plan list
 *   pnpm plan show persona@dominio.cl
 *   pnpm plan set persona@dominio.cl PRO
 */
const prisma = new PrismaClient()

function normalizeEmail(raw: string | undefined): string {
    return (raw ?? "").trim().toLowerCase()
}

function usage(): never {
    console.error(
        "Comandos disponibles: list | show <email> | set <email> <FREE|PRO|AGENCY>"
    )
    process.exit(1)
}

async function listPlans(): Promise<void> {
    const subscriptions = await prisma.subscription.findMany({
        orderBy: { createdAt: "asc" },
        select: {
            plan: true,
            status: true,
            trialEndsAt: true,
            grandfathered: true,
            workspace: {
                select: {
                    id: true,
                    name: true,
                    memberships: {
                        where: { role: "OWNER" },
                        take: 1,
                        select: { user: { select: { email: true } } },
                    },
                },
            },
        },
    })

    if (subscriptions.length === 0) {
        console.log("No hay suscripciones registradas.")
        return
    }

    const now = new Date()
    console.log(`Suscripciones (${subscriptions.length}):`)
    for (const sub of subscriptions) {
        const owner = sub.workspace.memberships[0]?.user.email ?? "sin owner"
        const effective = resolveEffectivePlan(sub, now)
        const days = trialDaysLeft(sub, now)
        const trial =
            sub.status === "TRIALING"
                ? ` · trial ${days} día(s)`
                : ""
        const legacy = sub.grandfathered ? " · grandfathered" : ""
        console.log(
            `- ${sub.workspace.name} (${owner}) · plan ${getPlanDefinition(sub.plan).name} [${sub.status}] · efectivo ${getPlanDefinition(effective).name}${trial}${legacy} · workspaceId: ${sub.workspace.id}`
        )
    }
}

async function showPlan(email: string): Promise<void> {
    if (!email) usage()
    const user = await prisma.user.findUnique({
        where: { email },
        select: {
            id: true,
            email: true,
            memberships: {
                orderBy: [{ createdAt: "asc" }, { id: "asc" }],
                take: 1,
                select: {
                    workspace: {
                        select: {
                            id: true,
                            name: true,
                            subscription: true,
                        },
                    },
                },
            },
        },
    })
    if (!user) throw new Error(`No existe ningún usuario con el email ${email}.`)

    const workspace = user.memberships[0]?.workspace
    if (!workspace) {
        console.log(`${user.email}: sin workspace asignado.`)
        return
    }
    if (!workspace.subscription) {
        console.log(
            `${user.email}: workspace "${workspace.name}" sin suscripción (se creará trial de 14 días al usarse).`
        )
        return
    }

    const now = new Date()
    const sub = workspace.subscription
    console.log(`Usuario: ${user.email}`)
    console.log(`Workspace: ${workspace.name} (${workspace.id})`)
    console.log(`Plan contractual: ${getPlanDefinition(sub.plan).name}`)
    console.log(`Estado: ${sub.status}`)
    console.log(`Plan efectivo: ${getPlanDefinition(resolveEffectivePlan(sub, now)).name}`)
    if (sub.status === "TRIALING") {
        console.log(`Trial restante: ${trialDaysLeft(sub, now)} día(s)`)
    }
    console.log(`Grandfathered: ${sub.grandfathered ? "sí" : "no"}`)
}

async function setPlan(email: string, planArg: string | undefined): Promise<void> {
    if (!email || !planArg) usage()
    const plan = planArg.trim().toUpperCase()
    if (!isPlan(plan)) {
        throw new Error("Plan inválido. Usa FREE, PRO o AGENCY.")
    }

    const user = await prisma.user.findUnique({
        where: { email },
        select: { id: true, email: true, name: true },
    })
    if (!user) throw new Error(`No existe ningún usuario con el email ${email}.`)

    let membership = await prisma.membership.findFirst({
        where: { userId: user.id },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        select: { workspace: { select: { id: true, name: true } } },
    })

    if (!membership) {
        const workspaceName = personalWorkspaceName({
            name: user.name,
            email: user.email,
        })
        const workspace = await prisma.workspace.create({
            data: {
                name: workspaceName,
                slug: buildWorkspaceSlug(workspaceName, user.id),
            },
            select: { id: true, name: true },
        })
        await prisma.membership.create({
            data: { workspaceId: workspace.id, userId: user.id, role: "OWNER" },
        })
        membership = { workspace }
    }

    const workspace = membership.workspace
    const previous = await prisma.subscription.findUnique({
        where: { workspaceId: workspace.id },
        select: { plan: true, status: true },
    })
    const data = manualSubscriptionData(plan)

    await prisma.subscription.upsert({
        where: { workspaceId: workspace.id },
        update: data,
        create: { workspaceId: workspace.id, ...data },
    })

    await prisma.adminAuditLog.create({
        data: {
            actorId: null,
            actorEmail: "cli:plan",
            action: "PLAN_CHANGED",
            targetUserId: user.id,
            targetEmail: user.email,
            metadata: {
                plan,
                previousPlan: previous?.plan ?? null,
                previousStatus: previous?.status ?? null,
                workspaceId: workspace.id,
                workspaceName: workspace.name,
            },
        },
    })

    console.log(
        `${user.email}: plan de "${workspace.name}" actualizado a ${getPlanDefinition(plan).name} (activo, sin trial).`
    )
}

async function main(): Promise<void> {
    const [command, emailArg, planArg] = process.argv.slice(2)
    const email = normalizeEmail(emailArg)

    switch (command) {
        case "list":
            await listPlans()
            break
        case "show":
            await showPlan(email)
            break
        case "set":
            await setPlan(email, planArg)
            break
        default:
            usage()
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
