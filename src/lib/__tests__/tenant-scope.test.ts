import { describe, expect, it } from "vitest"
import {
    currentTenantMode,
    isWorkspaceMember,
    pickActiveWorkspace,
    tenantFilter,
} from "@/lib/workspaces/scope"

describe("currentTenantMode", () => {
    it("filtra por usuario cuando WORKSPACES no está activo", () => {
        expect(currentTenantMode({})).toBe("USER")
        expect(currentTenantMode({ WORKSPACES: "false" })).toBe("USER")
    })

    it("filtra por workspace solo con WORKSPACES=true", () => {
        expect(currentTenantMode({ WORKSPACES: "true" })).toBe("WORKSPACE")
        expect(currentTenantMode({ WORKSPACES: "1" })).toBe("USER")
    })
})

describe("tenantFilter", () => {
    it("filtra por userId en modo USER", () => {
        expect(
            tenantFilter({ userId: "u1", workspaceId: "w1", mode: "USER" })
        ).toEqual({ userId: "u1" })
    })

    it("filtra por workspaceId en modo WORKSPACE", () => {
        expect(
            tenantFilter({ userId: "u1", workspaceId: "w1", mode: "WORKSPACE" })
        ).toEqual({ workspaceId: "w1" })
    })
})

describe("isWorkspaceMember", () => {
    it("acepta un workspace presente en las memberships", () => {
        expect(isWorkspaceMember([{ workspaceId: "w1" }], "w1")).toBe(true)
    })

    it("rechaza un workspace ajeno o vacío", () => {
        expect(isWorkspaceMember([{ workspaceId: "w1" }], "w2")).toBe(false)
        expect(isWorkspaceMember([{ workspaceId: "w1" }], null)).toBe(false)
        expect(isWorkspaceMember([], "w1")).toBe(false)
    })
})

describe("pickActiveWorkspace", () => {
    const rows = [
        { workspaceId: "w2", createdAt: new Date("2026-02-01T00:00:00Z") },
        { workspaceId: "w1", createdAt: new Date("2026-01-01T00:00:00Z") },
    ]

    it("elige el workspace solicitado si el usuario es miembro", () => {
        expect(pickActiveWorkspace(rows, "w2")).toBe("w2")
    })

    it("ignora un workspace solicitado ajeno y cae al más antiguo", () => {
        expect(pickActiveWorkspace(rows, "w3")).toBe("w1")
        expect(pickActiveWorkspace(rows, null)).toBe("w1")
    })

    it("devuelve null si no hay memberships", () => {
        expect(pickActiveWorkspace([], "w1")).toBeNull()
    })

    it("desempata por id cuando las fechas coinciden", () => {
        const sameDate = new Date("2026-01-01T00:00:00Z")
        expect(
            pickActiveWorkspace([
                { workspaceId: "w-b", createdAt: sameDate },
                { workspaceId: "w-a", createdAt: sameDate },
            ])
        ).toBe("w-a")
    })
})