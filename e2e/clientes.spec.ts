import { expect, test } from "@playwright/test"
import { loginAsE2eUser } from "./helpers"

test("crea, edita y elimina un cliente", async ({ page }) => {
    await loginAsE2eUser(page)
    await page.goto("/clientes")

    const originalName = `Cliente E2E ${Date.now()}`
    const updatedName = `${originalName} Editado`

    await page.getByRole("button", { name: "Nuevo Cliente", exact: true }).click()
    const createDialog = page.getByRole("dialog", { name: "Nuevo Cliente", exact: true })
    await createDialog.getByLabel("Nombre *", { exact: true }).fill(originalName)
    await createDialog.getByLabel("Email", { exact: true }).fill("cliente.e2e@example.invalid")
    await createDialog.getByRole("button", { name: "Guardar", exact: true }).click()

    await expect(createDialog).toBeHidden()
    await expect(page.getByRole("link", { name: originalName, exact: true })).toBeVisible()

    await page.getByRole("button", { name: `Editar cliente ${originalName}` }).click()
    const editDialog = page.getByRole("dialog", { name: "Editar Cliente", exact: true })
    await editDialog.getByLabel("Nombre *", { exact: true }).fill(updatedName)
    await editDialog.getByRole("button", { name: "Guardar", exact: true }).click()

    await expect(editDialog).toBeHidden()
    await expect(page.getByRole("link", { name: updatedName, exact: true })).toBeVisible()
    await expect(page.getByRole("link", { name: originalName, exact: true })).toBeHidden()

    await page.getByRole("button", { name: `Eliminar cliente ${updatedName}` }).click()
    const deleteDialog = page.getByRole("alertdialog", { name: "Eliminar cliente", exact: true })
    await deleteDialog.getByRole("button", { name: "Eliminar", exact: true }).click()

    await expect(deleteDialog).toBeHidden()
    await expect(page.getByRole("link", { name: updatedName, exact: true })).toBeHidden()
    await expect(page.getByText("Cliente eliminado", { exact: true })).toBeVisible()
})
