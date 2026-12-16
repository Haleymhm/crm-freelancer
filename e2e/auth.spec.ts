import { expect, test } from "@playwright/test"
import { E2E_TEST_USER } from "./test-data"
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
})
