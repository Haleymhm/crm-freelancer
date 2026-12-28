import { expect, type Page } from "@playwright/test"
import {
    E2E_BASELINE_DEAL,
    E2E_BILLING_USER,
    E2E_EMAIL_MEMBER,
    E2E_STAFF_USER,
    E2E_SUSPENDABLE_USER,
    E2E_TEAM_INVITEE,
    E2E_TEAM_OWNER,
    E2E_TEST_USER,
    futureIsoDate,
} from "./test-data"

async function loginAs(
    page: Page,
    user: { email: string; password: string },
    destination: { url: RegExp; heading: string } = {
        url: /\/$/,
        heading: "Dashboard",
    }
): Promise<void> {
    await page.goto("/login")
    await page.getByLabel("Correo electrónico", { exact: true }).fill(user.email)
    await page.getByLabel("Contraseña", { exact: true }).fill(user.password)
    await page.getByRole("button", { name: "Iniciar Sesión", exact: true }).click()

    await expect(page).toHaveURL(destination.url)
    await expect(
        page.getByRole("heading", { name: destination.heading, exact: true })
    ).toBeVisible()
}

export async function loginAsE2eUser(page: Page): Promise<void> {
    await loginAs(page, E2E_TEST_USER)
}

export async function loginAsStaff(page: Page): Promise<void> {
    await loginAs(page, E2E_STAFF_USER, {
        url: /\/admin$/,
        heading: "Administración",
    })
}

export async function loginAsSuspendable(page: Page): Promise<void> {
    await loginAs(page, E2E_SUSPENDABLE_USER)
}

export async function loginAsTeamOwner(page: Page): Promise<void> {
    await loginAs(page, E2E_TEAM_OWNER)
}

export async function loginAsTeamInvitee(page: Page): Promise<void> {
    await loginAs(page, E2E_TEAM_INVITEE)
}

export async function loginAsBillingUser(page: Page): Promise<void> {
    await loginAs(page, E2E_BILLING_USER)
}

export async function loginAsEmailMember(page: Page): Promise<void> {
    await loginAs(page, E2E_EMAIL_MEMBER)
}

export async function selectDeal(page: Page, dialog: ReturnType<Page["getByRole"]>) {
    await dialog.getByLabel("Deal *", { exact: true }).click()
    await page
        .getByRole("option", { name: E2E_BASELINE_DEAL.title, exact: true })
        .click()
}

async function extractDocumentNumbers(
    page: Page,
    pattern: RegExp
): Promise<string[]> {
    const rows = await page.getByRole("row").allTextContents()
    return rows.flatMap((row) => row.match(pattern) ?? [])
}

export async function createQuote(
    page: Page,
    options: {
        description: string
        quantity?: number
        unitPrice?: number
    }
): Promise<string> {
    const quantity = options.quantity ?? 2
    const unitPrice = options.unitPrice ?? 50
    const before = await extractDocumentNumbers(page, /COT-\d{4}-\d{3}/g)

    await page.getByRole("button", { name: "Nueva Cotización", exact: true }).click()
    const dialog = page.getByRole("dialog", { name: "Nueva Cotización", exact: true })
    await selectDeal(page, dialog)

    await dialog.getByLabel("Descripción del ítem 1", { exact: true }).fill(options.description)
    await dialog.getByLabel("Cantidad del ítem 1", { exact: true }).fill(String(quantity))
    await dialog.getByLabel("Precio unitario del ítem 1", { exact: true }).fill(String(unitPrice))
    await dialog.getByLabel("Impuesto (%)", { exact: true }).fill("19")
    await dialog.getByRole("button", { name: "Crear Cotización", exact: true }).click()

    await expect(dialog).toBeHidden()
    await expect
        .poll(async () => (await extractDocumentNumbers(page, /COT-\d{4}-\d{3}/g)).length)
        .toBeGreaterThan(before.length)

    const after = await extractDocumentNumbers(page, /COT-\d{4}-\d{3}/g)
    const created = after.filter((number) => !before.includes(number))
    expect(created).toHaveLength(1)
    return created[0]
}

export async function createInvoice(
    page: Page,
    options: {
        description: string
        quantity?: number
        unitPrice?: number
        quoteNumber?: string
    }
): Promise<string> {
    const quantity = options.quantity ?? 1
    const unitPrice = options.unitPrice ?? 50
    const before = await extractDocumentNumbers(page, /FAC-\d{4}-\d{3}/g)

    await page.getByRole("button", { name: "Nueva Factura", exact: true }).click()
    const dialog = page.getByRole("dialog", { name: "Nueva Factura", exact: true })
    await selectDeal(page, dialog)

    if (options.quoteNumber) {
        await dialog.getByLabel("Cotización (opcional)", { exact: true }).click()
        await expect(
            page.getByRole("option", { name: options.quoteNumber, exact: true })
        ).toBeVisible()
        await page
            .getByRole("option", { name: options.quoteNumber, exact: true })
            .click()
        await expect(
            dialog.getByLabel("Descripción del ítem 1", { exact: true })
        ).toHaveValue(options.description)
    } else {
        await dialog.getByLabel("Descripción del ítem 1", { exact: true }).fill(options.description)
        await dialog.getByLabel("Cantidad del ítem 1", { exact: true }).fill(String(quantity))
        await dialog.getByLabel("Precio unitario del ítem 1", { exact: true }).fill(String(unitPrice))
        await dialog.getByLabel("Impuesto (%)", { exact: true }).fill("19")
    }

    await dialog.getByLabel("Fecha de vencimiento *", { exact: true }).fill(futureIsoDate())
    await dialog.getByRole("button", { name: "Crear Factura", exact: true }).click()

    await expect(dialog).toBeHidden()
    await expect
        .poll(async () => (await extractDocumentNumbers(page, /FAC-\d{4}-\d{3}/g)).length)
        .toBeGreaterThan(before.length)

    const after = await extractDocumentNumbers(page, /FAC-\d{4}-\d{3}/g)
    const created = after.filter((number) => !before.includes(number))
    expect(created).toHaveLength(1)
    return created[0]
}
