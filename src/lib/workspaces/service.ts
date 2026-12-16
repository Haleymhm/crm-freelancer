import "server-only"
import { Prisma } from "@prisma/client"
import type { Prisma as PrismaTypes } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { buildWorkspaceSlug, personalWorkspaceName } from "./slug"
import { initialSubscriptionData } from "@/lib/billing/entitlements"

/**
 * Crea el workspace personal de un usuario con rol OWNER.
 *
 * Se usa al registrar una cuenta nueva y en el backfill. Es idempotente: si
 * el usuario ya pertenece a algún workspace, no se crea otro ni se modifica
 * su membership. Si dos peticiones compiten por crearlo, la que pierde la
 * carrera recupera la membership ya creada en lugar de fallar.
 */
export async function ensurePersonalWorkspace(user: {
    id: string
    name?: string | null
    email: string
}): Promise<string> {
    const existing = await prisma.membership.findFirst({
        where: { userId: user.id },
        select: { workspaceId: true },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    })

    if (existing) return existing.workspaceId

    const name = personalWorkspaceName(user)
    const slug = buildWorkspaceSlug(name, user.id)

    try {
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

        return workspace.id
    } catch (error) {
        if (
            error instanceof Prisma.PrismaClientKnownRequestError &&
            error.code === "P2002"
        ) {
            const membership = await prisma.membership.findFirst({
                where: { userId: user.id },
                select: { workspaceId: true },
                orderBy: [{ createdAt: "asc" }, { id: "asc" }],
            })
            if (membership) return membership.workspaceId
        }
        throw error
    }
}

/**
 * Variante transaccional: crea el workspace dentro de la misma transacción
 * que crea la cuenta, para que no queden usuarios sin workspace.
 */
export async function ensurePersonalWorkspaceTx(
    tx: PrismaTypes.TransactionClient,
    user: { id: string; name?: string | null; email: string }
): Promise<string> {
    const existing = await tx.membership.findFirst({
        where: { userId: user.id },
        select: { workspaceId: true },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    })

    if (existing) return existing.workspaceId

    const name = personalWorkspaceName(user)
    const slug = buildWorkspaceSlug(name, user.id)

    const workspace = await tx.workspace.create({
        data: {
            name,
            slug,
            subscription: { create: initialSubscriptionData() },
        },
        select: { id: true },
    })

    await tx.membership.create({
        data: {
            workspaceId: workspace.id,
            userId: user.id,
            role: "OWNER",
        },
    })

    return workspace.id
}

/** Lista los workspaces a los que pertenece un usuario. */
export async function listUserWorkspaces(userId: string) {
    return prisma.membership.findMany({
        where: { userId },
        select: {
            workspaceId: true,
            role: true,
            workspace: {
                select: { id: true, name: true, slug: true, createdAt: true },
            },
        },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    })
}

/** Indica si el usuario puede cambiar al workspace indicado. */
export async function isMemberOfWorkspace(
    userId: string,
    workspaceId: string
): Promise<boolean> {
    const membership = await prisma.membership.findUnique({
        where: { workspaceId_userId: { workspaceId, userId } },
        select: { workspaceId: true },
    })
    return Boolean(membership)
}