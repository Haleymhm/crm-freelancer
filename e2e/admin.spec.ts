import { expect, test } from "@playwright/test"
import { E2E_SUSPENDABLE_USER, E2E_TEST_USER } from "./test-data"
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

    test("agrega una nota interna y genera un enlace de restablecimiento", async ({
        page,
    }) => {
        await loginAsStaff(page)
        await page.goto(`/admin?q=${encodeURIComponent(E2E_TEST_USER.email)}`)
        await expect(
            page.getByRole("heading", { name: "Administración", exact: true })
        ).toBeVisible()
        await page
            .getByRole("row", { name: new RegExp(E2E_TEST_USER.email) })
            .getByRole("link", { name: "Ver", exact: true })
            .click()

        const note = `Nota E2E ${Date.now()}`
        await page.getByLabel("Nueva nota interna", { exact: true }).fill(note)
        await page.getByRole("button", { name: "Agregar nota", exact: true }).click()

        await expect(page.getByText(note, { exact: true })).toBeVisible()
        await expect(page.getByText("Agregó una nota interna", { exact: true })).toBeVisible()

        await page
            .getByRole("button", { name: "Generar enlace de restablecimiento", exact: true })
            .click()
        await expect(
            page.getByRole("textbox", {
                name: "Enlace de restablecimiento",
                exact: true,
            })
        ).toHaveValue(/\/restablecer\?token=/)
    })

    test("suspende una cuenta, bloquea el acceso y la reactiva", async ({
        page,
        browser,
    }) => {
        await loginAsStaff(page)
        await page.goto(`/admin?q=${encodeURIComponent(E2E_SUSPENDABLE_USER.email)}`)
        await expect(
            page.getByRole("heading", { name: "Administración", exact: true })
        ).toBeVisible()
        await page
            .getByRole("row", { name: new RegExp(E2E_SUSPENDABLE_USER.email) })
            .getByRole("link", { name: "Ver", exact: true })
            .click()

        await page.getByRole("button", { name: "Suspender cuenta", exact: true }).click()
        await page.getByLabel("Motivo (opcional)", { exact: true }).fill("Prueba E2E")
        await page.getByRole("button", { name: "Suspender", exact: true }).click()

        await expect(page.getByText("Suspendido", { exact: true })).toBeVisible()

        const userPage = await browser.newPage()
        try {
            await userPage.goto("/login")
            await userPage
                .getByLabel("Correo electrónico", { exact: true })
                .fill(E2E_SUSPENDABLE_USER.email)
            await userPage
                .getByLabel("Contraseña", { exact: true })
                .fill(E2E_SUSPENDABLE_USER.password)
            await userPage.getByRole("button", { name: "Iniciar Sesión", exact: true }).click()

            await expect(userPage).toHaveURL(/\/login$/)
            await expect(
                userPage.getByText("Credenciales incorrectas", { exact: true })
            ).toBeVisible()

            await page.getByRole("button", { name: "Reactivar cuenta", exact: true }).click()
            await page.getByRole("button", { name: "Reactivar", exact: true }).click()

            await expect(page.getByText("Suspendido", { exact: true })).toHaveCount(0)

            await userPage.getByRole("button", { name: "Iniciar Sesión", exact: true }).click()
            await expect(userPage).toHaveURL(/\/$/)
            await expect(
                userPage.getByRole("heading", { name: "Dashboard", exact: true })
            ).toBeVisible()
        } finally {
            await userPage.close()
        }
    })

    test("impersona una cuenta, muestra el banner y vuelve al staff", async ({
        page,
    }) => {
        await loginAsStaff(page)
        await page.goto(`/admin?q=${encodeURIComponent(E2E_TEST_USER.email)}`)
        await expect(
            page.getByRole("heading", { name: "Administración", exact: true })
        ).toBeVisible()
        await page
            .getByRole("row", { name: new RegExp(E2E_TEST_USER.email) })
            .getByRole("link", { name: "Ver", exact: true })
            .click()

        await page.getByRole("button", { name: "Impersonar cuenta", exact: true }).click()
        await page
            .getByLabel("Motivo (obligatorio)", { exact: true })
            .fill("Revisión de soporte E2E")
        await page
            .getByRole("button", { name: "Iniciar impersonación", exact: true })
            .click()

        await expect(page).toHaveURL(/\/$/)
        const banner = page.getByRole("status").filter({ hasText: "Viendo como" })
        await expect(banner).toBeVisible()
        await expect(banner).toContainText(E2E_TEST_USER.name)
        await expect(banner).toContainText("Revisión de soporte E2E")
        await expect(banner).toContainText("Expira en")

        await page.goto("/admin")
        await expect(page).toHaveURL(/\/$/)

        await page
            .getByRole("button", { name: "Salir de la impersonación", exact: true })
            .click()

        await expect(page).toHaveURL(/\/admin\/usuarios\//)
        await expect(
            page.getByRole("status").filter({ hasText: "Viendo como" })
        ).toHaveCount(0)
        await expect(
            page.getByText("Finalizó la impersonación", { exact: true })
        ).toBeVisible()
    })
})
