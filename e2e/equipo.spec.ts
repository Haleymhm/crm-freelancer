import { expect, test, type Page } from "@playwright/test"
import { PrismaClient } from "@prisma/client"
import { loginAsTeamInvitee, loginAsTeamOwner } from "./helpers"
import { E2E_TEAM_CLIENT, E2E_TEAM_INVITEE, E2E_TEAM_OWNER } from "./test-data"

test.describe.configure({ mode: "serial" })

const WORKSPACE_NAME = E2E_TEAM_OWNER.name

function origin(): string {
    return process.env.E2E_BASE_URL ?? "http://127.0.0.1:3107"
}

function sameOriginHeaders(): Record<string, string> {
    const baseUrl = origin()
    return { Origin: baseUrl, Host: new URL(baseUrl).host }
}

function connect(): PrismaClient {
    const databaseUrl = process.env.E2E_DATABASE_URL
    if (!databaseUrl) {
        throw new Error("E2E_DATABASE_URL es obligatoria para esta prueba.")
    }
    return new PrismaClient({ datasources: { db: { url: databaseUrl } } })
}

interface InvitationResponse {
    id: string
    email: string
    role: string
    expiresAt: string
    inviteUrl?: string
}

async function inviteFromUi(
    page: Page,
    email: string,
    role: "MEMBER" | "ADMIN" = "MEMBER"
): Promise<InvitationResponse> {
    await page.getByRole("button", { name: "Invitar miembro", exact: true }).click()
    const dialog = page.getByRole("dialog", { name: "Invitar miembro" })
    await dialog.getByLabel("Correo electrónico").fill(email)

    if (role !== "MEMBER") {
        await dialog.getByRole("combobox", { name: "Rol" }).click()
        await page.getByRole("option", { name: "Administrador", exact: true }).click()
    }

    const [response] = await Promise.all([
        page.waitForResponse(
            (candidate) =>
                candidate.url().endsWith("/api/equipo/invitaciones") &&
                candidate.request().method() === "POST"
        ),
        dialog.getByRole("button", { name: "Enviar invitación", exact: true }).click(),
    ])

    expect(response.status()).toBe(201)
    const data = (await response.json()) as InvitationResponse
    await expect(dialog).toBeHidden()
    return data
}

test.describe("Equipo e invitaciones", () => {
    test("invita por correo y el invitado acepta el workspace compartido", async ({
        page,
        browser,
    }) => {
        await loginAsTeamOwner(page)
        await page.goto("/equipo")
        await expect(page.getByRole("heading", { name: "Equipo", exact: true })).toBeVisible()

        const invitation = await inviteFromUi(page, E2E_TEAM_INVITEE.email)
        expect(invitation.email).toBe(E2E_TEAM_INVITEE.email)
        expect(invitation.role).toBe("MEMBER")
        expect(invitation.inviteUrl).toMatch(/\/invitaciones\/[0-9a-f]{64}$/)

        const inviteeContext = await browser.newContext()
        const inviteePage = await inviteeContext.newPage()
        try {
            await loginAsTeamInvitee(inviteePage)
            await inviteePage.goto(invitation.inviteUrl!)
            await expect(
                inviteePage.getByText(`Invitación a ${WORKSPACE_NAME}`, { exact: true })
            ).toBeVisible()

            await inviteePage
                .getByRole("button", { name: "Aceptar invitación", exact: true })
                .click()

            await expect(inviteePage).toHaveURL(/\/$/)
            await expect(
                inviteePage.getByRole("heading", { name: "Dashboard", exact: true })
            ).toBeVisible()

            const selector = inviteePage.getByLabel("Workspace activo")
            await expect(selector.locator("option:checked")).toHaveText(WORKSPACE_NAME)

            // El enlace es de un solo uso: reabrirlo ya no permite aceptar.
            await inviteePage.goto(invitation.inviteUrl!)
            await expect(inviteePage.getByText("Invitación no disponible")).toBeVisible()

            // Con WORKSPACES=true el invitado ve los datos del workspace compartido.
            await inviteePage.goto("/clientes")
            await expect(
                inviteePage.getByRole("link", { name: E2E_TEAM_CLIENT.name, exact: true })
            ).toBeVisible()
        } finally {
            await inviteeContext.close()
        }
    })

    test("un MEMBER no puede gestionar el equipo", async ({ page }) => {
        await loginAsTeamInvitee(page)
        await page.goto("/equipo")

        await page.getByLabel("Workspace activo").selectOption({ label: WORKSPACE_NAME })
        await expect(
            page.getByText(E2E_TEAM_OWNER.email, { exact: true }).first()
        ).toBeVisible()

        await expect(
            page.getByRole("button", { name: "Invitar miembro", exact: true })
        ).toHaveCount(0)
        await expect(page.getByRole("button", { name: "Expulsar", exact: true })).toHaveCount(0)
        await expect(
            page.getByRole("button", { name: "Transferir propiedad", exact: true })
        ).toHaveCount(0)

        const response = await page.request.post("/api/equipo/invitaciones", {
            headers: sameOriginHeaders(),
            data: { email: "e2e.intruso@example.invalid", role: "MEMBER" },
        })
        expect(response.status()).toBe(403)
    })

    test("revoca una invitación pendiente", async ({ page }) => {
        await loginAsTeamOwner(page)
        await page.goto("/equipo")

        const email = "e2e.team.revoke@example.invalid"
        await inviteFromUi(page, email)

        const row = page.getByRole("row").filter({ hasText: email })
        await expect(row.getByText("Pendiente", { exact: true })).toBeVisible()

        await row.getByRole("button", { name: "Revocar", exact: true }).click()
        const confirm = page.getByRole("alertdialog")
        const [response] = await Promise.all([
            page.waitForResponse(
                (candidate) =>
                    candidate.url().includes("/api/equipo/invitaciones/") &&
                    candidate.request().method() === "POST"
            ),
            confirm.getByRole("button", { name: "Revocar invitación", exact: true }).click(),
        ])

        expect(response.status()).toBe(200)
        await expect(row.getByText("Revocada", { exact: true })).toBeVisible()
        await expect(row.getByRole("button", { name: "Revocar", exact: true })).toHaveCount(0)
    })

    test("cambia el rol de un miembro y lo deja auditado", async ({ page }) => {
        await loginAsTeamOwner(page)
        await page.goto("/equipo")

        const row = page.getByRole("row").filter({ hasText: E2E_TEAM_INVITEE.email })
        const roleTrigger = row.getByRole("combobox", {
            name: `Rol de ${E2E_TEAM_INVITEE.email}`,
        })
        await expect(roleTrigger).toContainText("Miembro")

        await roleTrigger.click()
        const [response] = await Promise.all([
            page.waitForResponse(
                (candidate) =>
                    candidate.url().includes("/api/equipo/miembros/") &&
                    candidate.request().method() === "PATCH"
            ),
            page.getByRole("option", { name: "Administrador", exact: true }).click(),
        ])
        expect(response.status()).toBe(200)

        await expect(roleTrigger).toContainText("Administrador")
        const activity = page.locator("li").filter({ hasText: "Rol actualizado" }).first()
        await expect(activity).toContainText("Miembro → Administrador")
        await expect(activity).toContainText(E2E_TEAM_OWNER.email)
        await expect(activity).toContainText(E2E_TEAM_INVITEE.email)
    })

    test("transfiere la propiedad y deja un único propietario", async ({ page }) => {
        const prisma = connect()
        try {
            await loginAsTeamOwner(page)
            await page.goto("/equipo")

            const inviteeRow = page.getByRole("row").filter({ hasText: E2E_TEAM_INVITEE.email })
            await inviteeRow
                .getByRole("button", { name: "Transferir propiedad", exact: true })
                .click()

            const confirm = page.getByRole("alertdialog")
            const [response] = await Promise.all([
                page.waitForResponse(
                    (candidate) =>
                        candidate.url().endsWith("/api/equipo/transferir") &&
                        candidate.request().method() === "POST"
                ),
                confirm
                    .getByRole("button", { name: "Transferir propiedad", exact: true })
                    .click(),
            ])
            expect(response.status()).toBe(200)

            const ownerRow = page.getByRole("row").filter({ hasText: E2E_TEAM_OWNER.email })
            await expect(inviteeRow.getByText("Propietario", { exact: true })).toBeVisible()
            await expect(ownerRow.getByText("Administrador", { exact: true })).toBeVisible()
            await expect(
                page.getByRole("button", { name: "Transferir propiedad", exact: true })
            ).toHaveCount(0)
            await expect(
                page.locator("li").filter({ hasText: "Propiedad transferida" }).first()
            ).toBeVisible()

            const memberships = await prisma.membership.findMany({
                where: {
                    workspace: { name: WORKSPACE_NAME },
                    user: {
                        email: { in: [E2E_TEAM_OWNER.email, E2E_TEAM_INVITEE.email] },
                    },
                },
                select: { role: true, user: { select: { email: true } } },
            })
            const roles = Object.fromEntries(
                memberships.map((membership) => [membership.user.email, membership.role])
            )
            expect(roles[E2E_TEAM_OWNER.email]).toBe("ADMIN")
            expect(roles[E2E_TEAM_INVITEE.email]).toBe("OWNER")

            const owners = await prisma.membership.count({
                where: { workspace: { name: WORKSPACE_NAME }, role: "OWNER" },
            })
            expect(owners).toBe(1)

            const audit = await prisma.workspaceAuditLog.findFirst({
                where: {
                    action: "OWNERSHIP_TRANSFERRED",
                    targetEmail: E2E_TEAM_INVITEE.email,
                },
            })
            expect(audit).not.toBeNull()
        } finally {
            await prisma.$disconnect()
        }
    })
})
