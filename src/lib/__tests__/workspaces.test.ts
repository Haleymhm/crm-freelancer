import { describe, expect, it } from "vitest"
import {
    buildWorkspaceSlug,
    hashSuffix,
    personalWorkspaceName,
    slugifyWorkspaceName,
} from "@/lib/workspaces/slug"
import {
    buildBackfillPlan,
    summarizeOrphans,
} from "@/lib/workspaces/backfill-plan"

describe("slugifyWorkspaceName", () => {
    it("normaliza a minúsculas y sin acentos", () => {
        expect(slugifyWorkspaceName("Agencia Ñandú")).toBe("agencia-nandu")
        expect(slugifyWorkspaceName("Estudio Sebastián")).toBe("estudio-sebastian")
    })

    it("reemplaza caracteres no alfanuméricos por guiones", () => {
        expect(slugifyWorkspaceName("ACME Corp / Chile")).toBe("acme-corp-chile")
        expect(slugifyWorkspaceName("ventas 2026!")).toBe("ventas-2026")
    })

    it("no deja guiones al principio ni al final", () => {
        expect(slugifyWorkspaceName("  --Hola--  ")).toBe("hola")
    })

    it("usa un respaldo cuando el nombre no aporta caracteres válidos", () => {
        expect(slugifyWorkspaceName("")).toBe("espacio")
        expect(slugifyWorkspaceName("!!!")).toBe("espacio")
        expect(slugifyWorkspaceName("---")).toBe("espacio")
    })

    it("convierte la eñe en n, igual que el backfill en SQL", () => {
        expect(slugifyWorkspaceName("ñ")).toBe("n")
        expect(slugifyWorkspaceName("Año")).toBe("ano")
    })

    it("limita la longitud del slug", () => {
        const slug = slugifyWorkspaceName("a".repeat(80))
        expect(slug.length).toBeLessThanOrEqual(40)
    })
})

describe("hashSuffix", () => {
    it("devuelve 8 caracteres hexadecimales", () => {
        expect(hashSuffix("5b0add9e-f178-4b50-9b8c-f2185e19c36f")).toMatch(/^[0-9a-f]{8}$/)
    })

    it("es determinista", () => {
        expect(hashSuffix("usuario-1")).toBe(hashSuffix("usuario-1"))
    })

    it("distingue identificadores distintos", () => {
        expect(hashSuffix("usuario-1")).not.toBe(hashSuffix("usuario-2"))
    })
})

describe("buildWorkspaceSlug", () => {
    it("combina el nombre normalizado con el sufijo del propietario", () => {
        const slug = buildWorkspaceSlug("Agencia Ñandú", "owner-123")
        expect(slug).toBe(`agencia-nandu-${hashSuffix("owner-123")}`)
    })

    it("produce slugs distintos para propietarios con el mismo nombre", () => {
        expect(buildWorkspaceSlug("Agencia", "owner-1")).not.toBe(
            buildWorkspaceSlug("Agencia", "owner-2")
        )
    })

    it("es determinista para la misma entrada", () => {
        expect(buildWorkspaceSlug("Agencia", "owner-1")).toBe(
            buildWorkspaceSlug("Agencia", "owner-1")
        )
    })
})

describe("personalWorkspaceName", () => {
    it("usa el nombre del usuario cuando existe", () => {
        expect(personalWorkspaceName({ name: "Haleym Hidalgo", email: "h@x.cl" })).toBe(
            "Haleym Hidalgo"
        )
    })

    it("usa el prefijo del correo como respaldo", () => {
        expect(personalWorkspaceName({ name: null, email: "persona@empresa.cl" })).toBe(
            "persona"
        )
        expect(personalWorkspaceName({ name: "   ", email: "persona@empresa.cl" })).toBe(
            "persona"
        )
    })
})

describe("buildBackfillPlan", () => {
    it("crea un workspace OWNER para el usuario sin membership", () => {
        const plan = buildBackfillPlan([
            { id: "u1", name: "Ana", email: "ana@x.cl", memberships: [] },
        ])

        expect(plan.create).toHaveLength(1)
        expect(plan.create[0]).toMatchObject({ userId: "u1", role: "OWNER" })
        expect(plan.attach).toHaveLength(0)
        expect(plan.untouched).toHaveLength(0)
    })

    it("no vuelve a crear workspace si el usuario ya tiene membership", () => {
        const plan = buildBackfillPlan([
            {
                id: "u1",
                name: "Ana",
                email: "ana@x.cl",
                memberships: [{ workspaceId: "w1" }],
            },
        ])

        expect(plan.create).toHaveLength(0)
        expect(plan.attach).toEqual([{ userId: "u1", workspaceId: "w1" }])
        expect(plan.untouched).toEqual(["u1"])
    })

    it("asocia el registro de negocio al workspace más antiguo", () => {
        const plan = buildBackfillPlan([
            {
                id: "u1",
                name: "Ana",
                email: "ana@x.cl",
                memberships: [{ workspaceId: "w2" }, { workspaceId: "w1" }],
            },
        ])

        expect(plan.attach).toEqual([{ userId: "u1", workspaceId: "w1" }])
    })

    it("es idempotente: al reejecutarlo no crea nada nuevo", () => {
        const users = [{ id: "u1", name: "Ana", email: "ana@x.cl", memberships: [] }]
        const first = buildBackfillPlan(users)
        const second = buildBackfillPlan(
            users.map((user) => ({
                ...user,
                memberships: [{ workspaceId: first.create[0].userId }],
            }))
        )

        expect(second.create).toHaveLength(0)
        expect(second.untouched).toEqual(["u1"])
    })
})

describe("summarizeOrphans", () => {
    it("solo reporta las tablas con registros pendientes", () => {
        expect(summarizeOrphans({ clients: 0, deals: 3, quotes: 0 })).toEqual([
            { table: "deals", pending: 3 },
        ])
    })

    it("ordena por cantidad pendiente", () => {
        expect(summarizeOrphans({ clients: 2, deals: 7 })).toEqual([
            { table: "deals", pending: 7 },
            { table: "clients", pending: 2 },
        ])
    })
})