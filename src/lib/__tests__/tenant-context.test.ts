import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const { findMany, ensurePersonalWorkspace } = vi.hoisted(() => ({
    findMany: vi.fn(),
    ensurePersonalWorkspace: vi.fn(),
}))

vi.mock("@/lib/prisma", () => ({
    prisma: {
        membership: { findMany },
    },
}))

vi.mock("@/lib/workspaces/service", () => ({
    ensurePersonalWorkspace,
}))

vi.mock("@/lib/auth", () => ({
    auth: vi.fn(),
}))

import { resolveTenantScope } from "@/lib/workspaces/context"

const originalFlag = process.env.WORKSPACES

describe("resolveTenantScope", () => {
    beforeEach(() => {
        findMany.mockReset()
        ensurePersonalWorkspace.mockReset()
        delete process.env.WORKSPACES
    })

    afterEach(() => {
        if (originalFlag === undefined) delete process.env.WORKSPACES
        else process.env.WORKSPACES = originalFlag
    })

    it("devuelve null sin usuario autenticado", async () => {
        expect(await resolveTenantScope(null)).toBeNull()
        expect(await resolveTenantScope({ user: {} })).toBeNull()
        expect(findMany).not.toHaveBeenCalled()
    })

    it("usa el workspace solicitado cuando hay membership", async () => {
        findMany.mockResolvedValue([
            { workspaceId: "w1", createdAt: new Date("2026-01-01") },
            { workspaceId: "w2", createdAt: new Date("2026-02-01") },
        ])

        const scope = await resolveTenantScope({
            user: { id: "u1", workspaceId: "w2" },
        })

        expect(scope).toEqual({
            userId: "u1",
            workspaceId: "w2",
            mode: "USER",
        })
    })

    it("ignora un workspace manipulado que no está en memberships", async () => {
        findMany.mockResolvedValue([
            { workspaceId: "w1", createdAt: new Date("2026-01-01") },
        ])

        const scope = await resolveTenantScope({
            user: { id: "u1", workspaceId: "ajeno" },
        })

        expect(scope?.workspaceId).toBe("w1")
    })

    it("autocura el workspace personal si el usuario no tiene memberships", async () => {
        findMany.mockResolvedValue([])
        ensurePersonalWorkspace.mockResolvedValue("w-nuevo")

        const scope = await resolveTenantScope({
            user: { id: "u1", name: "Ana", email: "ana@x.cl" },
        })

        expect(ensurePersonalWorkspace).toHaveBeenCalledWith({
            id: "u1",
            name: "Ana",
            email: "ana@x.cl",
        })
        expect(scope?.workspaceId).toBe("w-nuevo")
    })

    it("respeta el flag WORKSPACES en el modo del alcance", async () => {
        process.env.WORKSPACES = "true"
        findMany.mockResolvedValue([
            { workspaceId: "w1", createdAt: new Date("2026-01-01") },
        ])

        const scope = await resolveTenantScope({ user: { id: "u1" } })

        expect(scope?.mode).toBe("WORKSPACE")
    })
})