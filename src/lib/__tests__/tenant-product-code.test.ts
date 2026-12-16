import { describe, expect, it, vi } from "vitest"

const { findMany } = vi.hoisted(() => ({ findMany: vi.fn() }))

vi.mock("@/lib/prisma", () => ({
    prisma: { product: { findMany } },
}))

import { getNextProductCode } from "@/lib/data/products"

describe("getNextProductCode", () => {
    it("sugiere el código a partir de los productos del workspace, no del usuario", async () => {
        findMany.mockResolvedValue([{ code: "PROD-001" }])

        const code = await getNextProductCode({
            userId: "u1",
            workspaceId: "w1",
            mode: "USER",
        })

        expect(code).toBe("PROD-002")
        expect(findMany).toHaveBeenCalledWith({
            where: { workspaceId: "w1" },
            select: { code: true },
        })
    })
})
