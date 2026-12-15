import { expect, test } from "@playwright/test"
import { E2E_TEST_USER } from "./test-data"
import { loginAsE2eUser, loginAsStaff } from "./helpers"

test.describe("Administración", () => {
    test("un usuario normal no puede acceder al backoffice", async ({ page }) => {
        await loginAsE2eUser(page)

        await expect(
            page
                .getByRole("navigation", { name: "Navegación principal" })
                .getByRole("link", { name: "Administración", exact: true })
        ).toHaveCount(0)

        await page.goto("/admin")

        await expect(page).toHaveURL(/\/$/)
        await expect(page.getByRole("heading", { name: "Dashboard", exact: true })).toBeVisible()
    })

    test("el staff consulta usuarios y queda auditado", async ({ page }) => {
        await loginAsStaff(page)

        const nav = page.getByRole("navigation", { name: "Navegación principal" })
        await expect(nav.getByRole("link", { name: "Administración", exact: true })).toBeVisible()
        await nav.getByRole("link", { name: "Administración", exact: true }).click()

        await expect(page).toHaveURL(/\/admin$/)
        await expect(
            page.getByRole("heading", { name: "Administración", exact: true })
        ).toBeVisible()

        await page.getByLabel("Buscar usuarios", { exact: true }).fill(E2E_TEST_USER.email)
        await page.getByRole("button", { name: "Buscar", exact: true }).click()

        const row = page.getByRole("row", { name: new RegExp(E2E_TEST_USER.email) })
        await expect(row).toBeVisible()
        await row.getByRole("link", { name: "Ver", exact: true }).click()

        await expect(page).toHaveURL(/\/admin\/usuarios\//)
        await expect(
            page.getByRole("heading", { name: E2E_TEST_USER.name, exact: true })
        ).toBeVisible()
        await expect(
            page.getByRole("heading", { name: "Uso del producto", exact: true })
        ).toBeVisible()
        await expect(page.getByText("Consultó el usuario", { exact: true })).toBeVisible()
    })
})
