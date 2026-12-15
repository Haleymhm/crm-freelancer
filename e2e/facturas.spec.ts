import { expect, test } from "@playwright/test"
import {
    createInvoice,
    createQuote,
    loginAsE2eUser,
} from "./helpers"
import { formatUsd, futureIsoDate } from "./test-data"

test("crea una factura desde una cotización sin duplicar el impuesto", async ({ page }) => {
    await loginAsE2eUser(page)
    await page.goto("/cotizaciones")

    const quoteNumber = await createQuote(page, {
        description: `Facturación E2E ${Date.now()}`,
        quantity: 2,
        unitPrice: 50,
    })

    const quotesResponse = await page.request.get("/api/cotizaciones?limit=100")
    expect(quotesResponse.ok()).toBe(true)
    const quotesPayload = (await quotesResponse.json()) as {
        items: Array<{ id: string; quoteNumber: string }>
    }
    const quoteId = quotesPayload.items.find((item) => item.quoteNumber === quoteNumber)?.id
    expect(quoteId).toBeTruthy()

    await page.goto("/facturas")
    await page.getByRole("button", { name: "Nueva Factura", exact: true }).click()
    const dialog = page.getByRole("dialog", { name: "Nueva Factura", exact: true })

    await dialog.getByLabel("Deal *", { exact: true }).click()
    await page.getByRole("option", { name: "Proyecto Base E2E", exact: true }).click()
    await dialog.getByLabel("Cotización (opcional)", { exact: true }).click()
    await expect(page.getByRole("option", { name: quoteNumber, exact: true })).toBeVisible()
    await page.getByRole("option", { name: quoteNumber, exact: true }).click()

    await expect(dialog.getByLabel("Impuesto (%)", { exact: true })).toHaveValue("16")
    await expect(dialog.getByText(formatUsd(16), { exact: true })).toBeVisible()
    await expect(dialog.getByText(formatUsd(116), { exact: true })).toBeVisible()
    await expect(dialog.getByText(formatUsd(132), { exact: true })).toHaveCount(0)

    await dialog.getByLabel("Fecha de vencimiento *", { exact: true }).fill(futureIsoDate())
    await dialog.getByRole("button", { name: "Crear Factura", exact: true }).click()
    await expect(dialog).toBeHidden()

    await expect
        .poll(async () => {
            const response = await page.request.get("/api/facturas?limit=100")
            if (!response.ok()) return null
            const payload = (await response.json()) as {
                items: Array<{
                    quoteId: string | null
                    subtotal: number
                    tax: number
                    taxRate: number
                    total: number
                }>
            }
            const invoice = payload.items.find((item) => item.quoteId === quoteId)
            return invoice
                ? JSON.stringify({
                      subtotal: invoice.subtotal,
                      tax: invoice.tax,
                      taxRate: invoice.taxRate,
                      total: invoice.total,
                  })
                : null
        })
        .toBe(JSON.stringify({ subtotal: 100, tax: 16, taxRate: 16, total: 116 }))
})

test("crea y envía una factura, y comprueba sentAt", async ({ page }) => {
    await loginAsE2eUser(page)
    await page.goto("/facturas")

    const invoiceNumber = await createInvoice(page, {
        description: "Factura independiente E2E",
        quantity: 1,
        unitPrice: 50,
    })

    const row = page.getByRole("row", { name: new RegExp(invoiceNumber) })
    await row.getByRole("button", { name: "Ver detalle", exact: true }).click()
    let dialog = page.getByRole("dialog", { name: `Factura ${invoiceNumber}`, exact: true })
    await dialog.getByRole("button", { name: "Enviar por correo", exact: true }).click()

    const emailDialog = page.getByRole("dialog", { name: "Enviar factura", exact: true })
    await emailDialog.getByLabel("Destinatario", { exact: true }).fill("factura.e2e@example.invalid")
    await emailDialog.getByLabel("Asunto", { exact: true }).fill("Factura E2E")
    await emailDialog.getByLabel("Mensaje (opcional)", { exact: true }).fill("Envío automatizado E2E")
    await emailDialog.getByRole("button", { name: "Enviar factura", exact: true }).click()

    await expect(emailDialog).toBeHidden()
    await expect(page.getByText("Correo enviado", { exact: true })).toBeVisible()

    await expect
        .poll(async () => {
            const response = await page.request.get("/api/facturas?limit=100")
            const payload = (await response.json()) as {
                items: Array<{ invoiceNumber: string; sentAt: string | null }>
            }
            return payload.items.find(
                (item) => item.invoiceNumber === invoiceNumber
            )?.sentAt
        })
        .toBeTruthy()

    await page.reload()
    await row.getByRole("button", { name: "Ver detalle", exact: true }).click()
    dialog = page.getByRole("dialog", { name: `Factura ${invoiceNumber}`, exact: true })
    await expect(dialog.getByText("Enviada:", { exact: true })).toBeVisible()

    const response = await page.request.get("/api/facturas?limit=100")
    expect(response.ok()).toBe(true)
    const payload = (await response.json()) as {
        items: Array<{ invoiceNumber: string; sentAt: string | null }>
    }
    const invoice = payload.items.find((item) => item.invoiceNumber === invoiceNumber)
    expect(invoice).toBeDefined()
    expect(invoice?.sentAt).toBeTruthy()
})
