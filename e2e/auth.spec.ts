import { expect, test } from "@playwright/test"
import { PrismaClient } from "@prisma/client"
import { E2E_TEST_USER, E2E_UNVERIFIED_USER } from "./test-data"
import { loginAsE2eUser } from "./helpers"

test.describe("Autenticación", () => {
    test("inicia sesión con credenciales válidas", async ({ page }) => {
        await loginAsE2eUser(page)

        await expect(page.getByRole("heading", { name: "Dashboard", exact: true })).toBeVisible()
        await expect(
            page.getByRole("navigation", { name: "Navegación principal" }).getByRole("link", {
                name: "Clientes",
                exact: true,
            })
        ).toBeVisible()
    })

    test("rechaza el registro con un dominio desechable", async ({ page }) => {
        await page.goto("/registro")
        await page.getByLabel("Nombre", { exact: true }).fill("Prueba Desechable")
        await page
            .getByLabel("Correo electrónico", { exact: true })
            .fill("prueba@mailinator.com")
        await page
            .getByLabel("Contraseña", { exact: true })
            .fill("Prueba-Desechable-2026!")
        await page
            .getByLabel("Confirmar Contraseña", { exact: true })
            .fill("Prueba-Desechable-2026!")
        await page.getByRole("button", { name: "Crear Cuenta", exact: true }).click()

        await expect(
            page.getByText("Usa un correo permanente. Los dominios temporales no están permitidos.", {
                exact: true,
            })
        ).toBeVisible()
        await expect(page).toHaveURL(/\/registro$/)
    })

    test("rechaza credenciales inválidas", async ({ page }) => {
        await page.goto("/login")
        await page.getByLabel("Correo electrónico", { exact: true }).fill(E2E_TEST_USER.email)
        await page.getByLabel("Contraseña", { exact: true }).fill("Credencial-Incorrecta-2026!")
        await page.getByRole("button", { name: "Iniciar Sesión", exact: true }).click()

        await expect(page.getByText("Credenciales incorrectas", { exact: true })).toBeVisible()
        await expect(page).toHaveURL(/\/login$/)
    })

    test("bloquea el login sin verificar y reenvía el enlace con rate limit", async ({
        page,
    }) => {
        await page.goto("/login")
        await page
            .getByLabel("Correo electrónico", { exact: true })
            .fill(E2E_UNVERIFIED_USER.email)
        await page
            .getByLabel("Contraseña", { exact: true })
            .fill(E2E_UNVERIFIED_USER.password)
        await page.getByRole("button", { name: "Iniciar Sesión", exact: true }).click()

        await expect(
            page.getByText("Debes verificar tu correo electrónico antes de iniciar sesión.", {
                exact: true,
            })
        ).toBeVisible()
        await page
            .getByRole("link", { name: "Reenviar correo de verificación", exact: true })
            .click()

        await expect(page).toHaveURL(/\/reenviar-verificacion\?email=/)
        await expect(page.getByLabel("Correo electrónico", { exact: true })).toHaveValue(
            E2E_UNVERIFIED_USER.email
        )
        await page.getByRole("button", { name: "Reenviar enlace", exact: true }).click()
        await expect(page.getByRole("status")).toContainText(
            "Si el correo pertenece a una cuenta pendiente de verificación"
        )

        const databaseUrl = process.env.E2E_DATABASE_URL
        expect(databaseUrl).toBeTruthy()
        const prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } })
        try {
            await expect
                .poll(async () =>
                    prisma.emailSend.count({
                        where: {
                            recipient: E2E_UNVERIFIED_USER.email,
                            kind: "auth_verification",
                            status: "SENT",
                        },
                    })
                )
                .toBeGreaterThanOrEqual(1)
        } finally {
            await prisma.$disconnect()
        }
    })
})
