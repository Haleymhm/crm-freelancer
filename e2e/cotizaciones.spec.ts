import { readFile } from "node:fs/promises"
import { expect, test } from "@playwright/test"
import { createQuote, loginAsE2eUser } from "./helpers"
import { formatClp } from "./test-data"

test("crea una cotización, cambia su estado y descarga el PDF", async ({ page }) => {
    await loginAsE2eUser(page)
    await page.goto("/cotizaciones")

    const description = `Servicio E2E ${Date.now()}`
    const quoteNumber = await createQuote(page, {
        description,
        quantity: 2,
        unitPrice: 50,
    })

    const row = page.getByRole("row", { name: new RegExp(quoteNumber) })
    await expect(row).toBeVisible()
    await expect(row.getByText(formatClp(119), { exact: true })).toBeVisible()

    await row.click()
    let dialog = page.getByRole("dialog", { name: quoteNumber, exact: true })
    await expect(dialog.getByText(formatClp(119), { exact: true })).toBeVisible()
    await dialog.getByRole("button", { name: "Marcar como Enviada", exact: true }).click()

    await expect(dialog).toBeHidden()
    await expect(row.getByText("Enviada", { exact: true })).toBeVisible()

    await row.click()
    dialog = page.getByRole("dialog", { name: quoteNumber, exact: true })
    const downloadPromise = page.waitForEvent("download")
    await dialog.getByRole("link", { name: "Exportar PDF", exact: true }).click()
    const download = await downloadPromise

    expect(download.suggestedFilename()).toBe(`${quoteNumber}.pdf`)
    const path = await download.path()
    expect(path).not.toBeNull()

    const pdf = await readFile(path!)
    expect(pdf.length).toBeGreaterThan(100)
    expect(pdf.subarray(0, 5).toString("ascii")).toBe("%PDF-")
})
