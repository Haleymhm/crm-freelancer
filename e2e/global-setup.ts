import { execFileSync } from "node:child_process"
import { PrismaClient } from "@prisma/client"
import bcrypt from "bcryptjs"
import { buildWorkspaceSlug, personalWorkspaceName } from "../src/lib/workspaces/slug"
import {
    E2E_BASELINE_CLIENT,
    E2E_BASELINE_DEAL,
    E2E_BASELINE_INVOICE,
    E2E_STAFF_USER,
    E2E_SUSPENDABLE_USER,
    E2E_TEAM_CLIENT,
    E2E_TEAM_INVITEE,
    E2E_TEAM_OWNER,
    E2E_TEST_USER,
} from "./test-data"

function requireDatabaseUrl(): string {
    const url = process.env.E2E_DATABASE_URL
    if (!url) {
        throw new Error(
            "E2E_DATABASE_URL es obligatoria. E2E nunca debe ejecutarse sobre la base de datos principal."
        )
    }
    return url
}

/**
 * Crea el workspace personal de un usuario con rol OWNER.
 * Es idempotente: si ya tiene membership, devuelve ese workspace.
 */
async function ensurePersonalWorkspace(
    tx: Omit<PrismaClient, "$connect" | "$disconnect" | "$on" | "$transaction" | "$use" | "$extends">,
    user: { id: string; name: string | null; email: string }
): Promise<string> {
    const existing = await tx.membership.findFirst({
        where: { userId: user.id },
        select: { workspaceId: true },
        orderBy: { createdAt: "asc" },
    })

    if (existing) return existing.workspaceId

    const name = personalWorkspaceName(user)
    const slug = buildWorkspaceSlug(name, user.id)

    const workspace = await tx.workspace.create({
        data: { name, slug },
        select: { id: true },
    })

    await tx.membership.create({
        data: { workspaceId: workspace.id, userId: user.id, role: "OWNER" },
    })

    return workspace.id
}

async function applyMigrations(databaseUrl: string): Promise<void> {
    const env = {
        ...process.env,
        DATABASE_URL: databaseUrl,
    }

    try {
        execFileSync("pnpm", ["exec", "prisma", "migrate", "status"], {
            cwd: process.cwd(),
            env,
            stdio: "ignore",
        })
        return
    } catch {
        // La base está desactualizada (o no se pudo consultar): se intentará
        // aplicar el historial con reintentos para tolerar locks transitorios.
    }

    let lastError: unknown
    for (let attempt = 1; attempt <= 3; attempt++) {
        try {
            execFileSync("pnpm", ["exec", "prisma", "migrate", "deploy"], {
                cwd: process.cwd(),
                env,
                stdio: "inherit",
            })
            return
        } catch (error) {
            lastError = error
            if (attempt < 3) {
                await new Promise((resolve) => setTimeout(resolve, attempt * 2000))
            }
        }
    }

    throw lastError
}

export default async function globalSetup(): Promise<void> {
    const databaseUrl = requireDatabaseUrl()
    await applyMigrations(databaseUrl)

    const prisma = new PrismaClient({
        datasources: { db: { url: databaseUrl } },
    })

    try {
        const e2eEmails = [
            E2E_TEST_USER.email,
            E2E_STAFF_USER.email,
            E2E_SUSPENDABLE_USER.email,
            E2E_TEAM_OWNER.email,
            E2E_TEAM_INVITEE.email,
        ]
        await prisma.adminAuditLog.deleteMany({
            where: { actorEmail: { in: e2eEmails } },
        })
        await prisma.workspaceAuditLog.deleteMany({
            where: {
                OR: [
                    { actorEmail: { in: e2eEmails } },
                    { targetEmail: { in: e2eEmails } },
                ],
            },
        })
        await prisma.user.deleteMany({ where: { email: { in: e2eEmails } } })

        const staffPassword = await bcrypt.hash(E2E_STAFF_USER.password, 12)
        const staff = await prisma.user.create({
            data: {
                email: E2E_STAFF_USER.email,
                password: staffPassword,
                name: E2E_STAFF_USER.name,
                emailVerified: new Date(),
                role: "STAFF",
            },
        })
        await ensurePersonalWorkspace(prisma, staff)

        const suspendablePassword = await bcrypt.hash(E2E_SUSPENDABLE_USER.password, 12)
        const suspendable = await prisma.user.create({
            data: {
                email: E2E_SUSPENDABLE_USER.email,
                password: suspendablePassword,
                name: E2E_SUSPENDABLE_USER.name,
            },
        })
        await ensurePersonalWorkspace(prisma, suspendable)

        const password = await bcrypt.hash(E2E_TEST_USER.password, 12)
        const user = await prisma.user.create({
            data: {
                email: E2E_TEST_USER.email,
                password,
                name: E2E_TEST_USER.name,
                emailVerified: new Date(),
            },
        })
        const workspaceId = await ensurePersonalWorkspace(prisma, user)

        await prisma.client.create({
            data: {
                id: E2E_BASELINE_CLIENT.id,
                userId: user.id,
                workspaceId,
                name: E2E_BASELINE_CLIENT.name,
                type: "EMPRESA",
                email: E2E_BASELINE_CLIENT.email,
            },
        })

        await prisma.deal.create({
            data: {
                id: E2E_BASELINE_DEAL.id,
                userId: user.id,
                workspaceId,
                clientId: E2E_BASELINE_CLIENT.id,
                title: E2E_BASELINE_DEAL.title,
                value: E2E_BASELINE_DEAL.value,
                stage: "PROSPECTO",
            },
        })

        const teamOwnerPassword = await bcrypt.hash(E2E_TEAM_OWNER.password, 12)
        const teamOwner = await prisma.user.create({
            data: {
                email: E2E_TEAM_OWNER.email,
                password: teamOwnerPassword,
                name: E2E_TEAM_OWNER.name,
                emailVerified: new Date(),
            },
        })
        const teamWorkspaceId = await ensurePersonalWorkspace(prisma, teamOwner)

        await prisma.client.create({
            data: {
                id: E2E_TEAM_CLIENT.id,
                userId: teamOwner.id,
                workspaceId: teamWorkspaceId,
                name: E2E_TEAM_CLIENT.name,
                type: "EMPRESA",
            },
        })

        const teamInviteePassword = await bcrypt.hash(E2E_TEAM_INVITEE.password, 12)
        const teamInvitee = await prisma.user.create({
            data: {
                email: E2E_TEAM_INVITEE.email,
                password: teamInviteePassword,
                name: E2E_TEAM_INVITEE.name,
                emailVerified: new Date(),
            },
        })
        await ensurePersonalWorkspace(prisma, teamInvitee)

        await prisma.invoice.create({
            data: {
                id: E2E_BASELINE_INVOICE.id,
                userId: user.id,
                workspaceId,
                dealId: E2E_BASELINE_DEAL.id,
                invoiceNumber: E2E_BASELINE_INVOICE.invoiceNumber,
                items: [
                    {
                        description: "Factura base E2E",
                        quantity: 1,
                        unitPrice: E2E_BASELINE_INVOICE.subtotal,
                        total: E2E_BASELINE_INVOICE.subtotal,
                    },
                ],
                subtotal: E2E_BASELINE_INVOICE.subtotal,
                tax: E2E_BASELINE_INVOICE.tax,
                taxRate: 19,
                total: E2E_BASELINE_INVOICE.total,
                status: "PENDIENTE",
                dueDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
            },
        })
    } finally {
        await prisma.$disconnect()
    }
}
