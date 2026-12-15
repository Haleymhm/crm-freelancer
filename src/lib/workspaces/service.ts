import "server-only"
import type { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { buildWorkspaceSlug, personalWorkspaceName } from "./slug"

/**
 * Crea el workspace personal de un usuario con rol OWNER.
 *
 * Se usa al registrar una cuenta nueva y en el backfill. Es idempotente: si
 * el usuario ya pertenece a algún workspace, no se crea otro ni se modifica
 * su membership.
 */
export async function ensurePersonalWorkspace(
    user: { id: string; name?: string | null; email: string }
): Promise<string> {
    const existing = await prisma.membership.findFirst({
        where: { userId: user.id },
        select: { workspaceId: true },
        orderBy: { createdAt: "asc" },
    })

    if (existing) return existing.workspaceId

    const name = personalWorkspaceName(user)
    const slug = buildWorkspaceSlug(name, user.id)

    const workspace = await prisma.workspace.create({
        data: { name, slug },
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
}

/**
 * Variante transaccional: crea el workspace dentro de la misma transacción
 * que crea la cuenta, para que no queden usuarios sin workspace.
 */
export async function ensurePersonalWorkspaceTx(
    tx: Prisma.TransactionClient,
    user: { id: string; name?: string | null; email: string }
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
        orderBy: { createdAt: "asc" },
    })
}