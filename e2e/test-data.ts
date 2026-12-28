export const E2E_TEST_USER = {
    email: "e2e.user@example.invalid",
    password: "E2E-Test-Password-2026!",
    name: "Usuario E2E",
} as const

export const E2E_SUSPENDABLE_USER = {
    email: "e2e.suspendable@example.invalid",
    password: "E2E-Suspendable-Password-2026!",
    name: "Usuario Suspendible E2E",
} as const

export const E2E_UNVERIFIED_USER = {
    email: "e2e.unverified@example.invalid",
    password: "E2E-Unverified-Password-2026!",
    name: "Usuario Sin Verificar E2E",
} as const

export const E2E_STAFF_USER = {
    email: "e2e.admin@example.invalid",
    password: "E2E-Staff-Password-2026!",
    name: "Staff E2E",
} as const

export const E2E_TEAM_OWNER = {
    email: "e2e.team.owner@example.invalid",
    password: "E2E-Team-Owner-Password-2026!",
    name: "Propietario Equipo E2E",
} as const

export const E2E_TEAM_INVITEE = {
    email: "e2e.team.invitee@example.invalid",
    password: "E2E-Team-Invitee-Password-2026!",
    name: "Invitado Equipo E2E",
} as const

export const E2E_BILLING_USER = {
    email: "e2e.billing@example.invalid",
    password: "E2E-Billing-Password-2026!",
    name: "Usuario Planes E2E",
} as const

export const E2E_EMAIL_MEMBER = {
    email: "e2e.email.member@example.invalid",
    password: "E2E-Email-Member-Password-2026!",
    name: "Miembro Correo E2E",
} as const

export const E2E_BILLING_CLIENT = {
    id: "e2e-billing-client",
    name: "Cliente Planes E2E",
} as const

export const E2E_BILLING_DEAL = {
    id: "e2e-billing-deal",
    title: "Proyecto Planes E2E",
    value: 500,
} as const

export const E2E_TEAM_CLIENT = {
    id: "e2e-team-client",
    name: "Cliente Equipo E2E",
} as const

export const E2E_BASELINE_CLIENT = {
    id: "e2e-client-baseline",
    name: "Cliente Base E2E",
    email: "cliente.base.e2e@example.invalid",
} as const

export const E2E_BASELINE_DEAL = {
    id: "e2e-deal-baseline",
    title: "Proyecto Base E2E",
    value: 1000,
} as const

export const E2E_BASELINE_INVOICE = {
    id: "e2e-invoice-baseline",
    invoiceNumber: "FAC-E2E-BASE",
    subtotal: 100,
    tax: 19,
    total: 119,
} as const

export function futureIsoDate(): string {
    const date = new Date()
    date.setUTCDate(date.getUTCDate() + 30)
    return date.toISOString().slice(0, 10)
}

export function formatClp(amount: number): string {
    return new Intl.NumberFormat("es-CL", {
        style: "currency",
        currency: "CLP",
        maximumFractionDigits: 0,
    }).format(amount)
}
