import { expect, test } from "@playwright/test"
import { PrismaClient } from "@prisma/client"

/**
 * La 7.1 no cambia la UI: el workspace es invisible todavía. La prueba
 * comprueba el efecto real en la base de datos a través de la API de registro,
 * que es el punto donde una cuenta nueva debe quedar con su workspace.
 */
function connect(): PrismaClient {
    const databaseUrl = process.env.E2E_DATABASE_URL
    if (!databaseUrl) {
        throw new Error("E2E_DATABASE_URL es obligatoria para esta prueba.")
    }
    return new PrismaClient({ datasources: { db: { url: databaseUrl } } })
}

test.describe("Workspaces", () => {
    test("un registro nuevo crea su workspace personal con rol OWNER", async ({
        page,
        request,
    }) => {
        const prisma = connect()
        const email = `e2e.workspace.${Date.now()}@example.invalid`
        const origin = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3107"

        try {
            const response = await request.post("/api/registro", {
                headers: {
                    // La API exige same-origin: el Origin debe coincidir con el host.
                    Origin: origin,
                    Host: new URL(origin).host,
                },
                data: {
                    name: "Usuario Workspace E2E",
                    email,
                    password: "E2E-Workspace-Password-2026!",
                },
            })

            expect(response.status()).toBe(202)

            const user = await prisma.user.findUnique({
                where: { email },
                select: {
                    id: true,
                    memberships: {
                        select: {
                            role: true,
                            workspace: { select: { id: true, name: true, slug: true } },
                        },
                    },
                },
            })

            expect(user).not.toBeNull()
            expect(user?.memberships).toHaveLength(1)
            expect(user?.memberships[0]?.role).toBe("OWNER")
            expect(user?.memberships[0]?.workspace.name).toBe("Usuario Workspace E2E")
            expect(user?.memberships[0]?.workspace.slug).toMatch(
                /^usuario-workspace-e2e-[0-9a-f]{8}$/
            )

            // La página de registro sigue funcionando con normalidad.
            await page.goto("/registro")
            await expect(page.getByRole("heading", { name: "Crear Cuenta" })).toBeVisible()
        } finally {
            await prisma.user.deleteMany({ where: { email } })
            await prisma.$disconnect()
        }
    })
})