import { readFile } from "node:fs/promises"
import { expect, test, type Download, type Page } from "@playwright/test"
import { loginAsE2eUser } from "./helpers"
import { E2E_BASELINE_DEAL, E2E_BASELINE_INVOICE } from "./test-data"

async function downloadCsv(page: Page, linkName: string): Promise<Download> {
    const downloadPromise = page.waitForEvent("download")
    await page.getByRole("link", { name: linkName, exact: true }).click()
    return downloadPromise
}

test("exporta deals y facturas en CSV con cabecera y contenido", async ({ page }) => {
    await loginAsE2eUser(page)
    await page.goto("/reportes")

    const dealsDownload = await downloadCsv(page, "Deals CSV")
    expect(dealsDownload.suggestedFilename()).toMatch(/^deals-.*\.csv$/)
    const dealsPath = await dealsDownload.path()
    expect(dealsPath).not.toBeNull()

    const dealsCsv = await readFile(dealsPath!, "utf8")
    expect(dealsCsv).toContain(
        "Título,Cliente,Etapa,Valor,Cierre estimado,Cerrado el,Creado el"
    )
    expect(dealsCsv).toContain(E2E_BASELINE_DEAL.title)
    expect(dealsCsv).toContain("Cliente Base E2E")

    const invoicesDownload = await downloadCsv(page, "Facturas CSV")
    expect(invoicesDownload.suggestedFilename()).toMatch(/^invoices-.*\.csv$/)
    const invoicesPath = await invoicesDownload.path()
    expect(invoicesPath).not.toBeNull()

    const invoicesCsv = await readFile(invoicesPath!, "utf8")
    expect(invoicesCsv).toContain(
        "Número,Deal,Cliente,Estado,Subtotal,Impuesto,Total,Vencimiento,Pagada el,Enviada el,Creada el"
    )
    expect(invoicesCsv).toContain(E2E_BASELINE_INVOICE.invoiceNumber)
    expect(invoicesCsv).toContain(E2E_BASELINE_DEAL.title)
})
