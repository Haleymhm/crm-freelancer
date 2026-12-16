import { PrismaClient } from "@prisma/client"
import bcrypt from "bcryptjs"
import { buildWorkspaceSlug, personalWorkspaceName } from "../src/lib/workspaces/slug"
import { manualSubscriptionData } from "../src/lib/billing/entitlements"

const prisma = new PrismaClient()

/**
 * Seed idempotente: todos los registros usan IDs fijos y se crean con upsert,
 * así que puede ejecutarse varias veces sin duplicar datos ni borrar registros
 * de otros usuarios.
 */

const SEED_CLIENTS = [
    {
        id: "seed-client-1",
        type: "EMPRESA" as const,
        name: "ACME Corp",
        taxId: "76.123.456-7",
        email: "contact@acme.com",
        phone: "+56 9 1234 5678",
        contactName: "John Doe",
        website: "https://acme.com",
        address: "Av. Principal 123, Santiago",
        notes: "Cliente corporativo interesado en rediseño web.",
    },
    {
        id: "seed-client-2",
        type: "EMPRESA" as const,
        name: "Tech Solutions",
        taxId: "77.987.654-3",
        email: "info@techsolutions.com",
        phone: "+56 9 8765 4321",
        contactName: "Jane Smith",
        website: "https://techsolutions.com",
        address: "Calle Innovación 456, Providencia",
        notes: "Agencia partner para desarrollo móvil.",
    },
    {
        id: "seed-client-3",
        type: "PERSONA" as const,
        name: "María González",
        taxId: "18.456.789-0",
        email: "maria.gonzalez@gmail.com",
        phone: "+56 9 5555 4444",
        address: "Pasaje Los Aromos 89, Valparaíso",
        notes: "Consultoría freelance para tienda online.",
    },
]

const SEED_DEALS = [
    {
        id: "seed-deal-1",
        title: "Seed Deal - Web Development",
        description: "Website redesign project",
        value: 15000,
        stage: "PROSPECTO" as const,
        clientId: "seed-client-1",
    },
    {
        id: "seed-deal-2",
        title: "Seed Deal - Mobile App",
        description: "Mobile app development",
        value: 25000,
        stage: "CONTACTADO" as const,
        clientId: "seed-client-2",
    },
    {
        id: "seed-deal-3",
        title: "Seed Deal - Consulting",
        description: "Technical consulting",
        value: 8000,
        stage: "PROPUESTA_ENVIADA" as const,
        clientId: "seed-client-3",
    },
]

async function main() {
    if (process.env.NODE_ENV === "production" && process.env.ALLOW_SEED !== "true") {
        throw new Error("El seed está bloqueado en producción")
    }

    const seedPassword = process.env.SEED_PASSWORD
    const seedEmail = (process.env.SEED_EMAIL ?? "seed@example.invalid").trim().toLowerCase()

    if (!seedPassword || seedPassword.length < 16) {
        throw new Error("SEED_PASSWORD debe tener al menos 16 caracteres")
    }

    console.log("Starting seed...")

    const hashedPassword = await bcrypt.hash(seedPassword, 12)

    const user = await prisma.user.upsert({
        where: { email: seedEmail },
        update: {},
        create: {
            email: seedEmail,
            password: hashedPassword,
            name: "Seed User",
            emailVerified: new Date(),
        },
    })

    console.log("Created/Found user:", user.email)

    // Workspace personal del usuario (idempotente): el seed debe dejar el
    // entorno alineado con producción, donde toda cuenta tiene uno.
    const existingMembership = await prisma.membership.findFirst({
        where: { userId: user.id },
        select: { workspaceId: true },
    })

    let workspaceId = existingMembership?.workspaceId
    if (!workspaceId) {
        const workspaceName = personalWorkspaceName({
            name: user.name,
            email: user.email,
        })
        const workspace = await prisma.workspace.create({
            data: {
                name: workspaceName,
                slug: buildWorkspaceSlug(workspaceName, user.id),
                subscription: { create: manualSubscriptionData("PRO") },
            },
            select: { id: true },
        })
        await prisma.membership.create({
            data: { workspaceId: workspace.id, userId: user.id, role: "OWNER" },
        })
        workspaceId = workspace.id
    }

    await prisma.subscription.upsert({
        where: { workspaceId },
        update: {},
        create: { workspaceId, ...manualSubscriptionData("PRO") },
    })

    console.log("Created/Found workspace:", workspaceId)

    for (const client of SEED_CLIENTS) {
        const { id, ...data } = client
        await prisma.client.upsert({
            where: { id },
            update: { ...data, userId: user.id, workspaceId },
            create: { id, ...data, userId: user.id, workspaceId },
        })
    }

    console.log(`Upserted ${SEED_CLIENTS.length} clients`)

    // Limpieza de seeds antiguos (versiones previas creaban IDs aleatorios).
    // Solo afecta a este usuario.
    const seedDealIds = SEED_DEALS.map((deal) => deal.id)
    await prisma.deal.deleteMany({
        where: {
            userId: user.id,
            id: { notIn: seedDealIds },
            title: { startsWith: "Seed Deal - " },
        },
    })

    for (const deal of SEED_DEALS) {
        const { id, ...data } = deal
        await prisma.deal.upsert({
            where: { id },
            update: { ...data, userId: user.id, workspaceId },
            create: { id, ...data, userId: user.id, workspaceId },
        })
    }

    console.log(`Upserted ${SEED_DEALS.length} deals`)

    const year = new Date().getFullYear()

    await prisma.quote.upsert({
        where: { id: "seed-quote-1" },
        update: {},
        create: {
            id: "seed-quote-1",
            userId: user.id,
            workspaceId,
            dealId: "seed-deal-3",
            quoteNumber: `COT-${year}-001`,
            items: [
                {
                    description: "Consultoría técnica (horas)",
                    quantity: 20,
                    unitPrice: 400,
                    total: 8000,
                },
            ],
            subtotal: 8000,
            tax: 1520,
            taxRate: 19,
            total: 9520,
            status: "ENVIADA",
            validUntil: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
            notes: "Propuesta de consultoría por 20 horas.",
            sentAt: new Date(),
        },
    })

    await prisma.invoice.upsert({
        where: { id: "seed-invoice-1" },
        update: {},
        create: {
            id: "seed-invoice-1",
            userId: user.id,
            workspaceId,
            dealId: "seed-deal-2",
            invoiceNumber: `FAC-${year}-001`,
            items: [
                {
                    description: "Desarrollo de app móvil (fase 1)",
                    quantity: 1,
                    unitPrice: 25000,
                    total: 25000,
                },
            ],
            subtotal: 25000,
            tax: 4750,
            taxRate: 19,
            total: 29750,
            status: "PENDIENTE",
            dueDate: new Date(Date.now() + 15 * 24 * 60 * 60 * 1000),
            sentAt: new Date(),
            notes: "Anticipo de la fase 1.",
        },
    })

    await prisma.interaction.upsert({
        where: { id: "seed-interaction-1" },
        update: {},
        create: {
            id: "seed-interaction-1",
            type: "LLAMADA",
            subject: "Llamada de descubrimiento",
            notes: "Se revisaron objetivos y alcance del proyecto.",
            clientId: "seed-client-1",
            dealId: "seed-deal-1",
            userId: user.id,
            workspaceId,
        },
    })

    await prisma.reminder.upsert({
        where: { id: "seed-reminder-1" },
        update: {},
        create: {
            id: "seed-reminder-1",
            dealId: "seed-deal-1",
            userId: user.id,
            workspaceId,
            message: "Enviar propuesta de rediseño web",
            dueDate: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000),
        },
    })

    console.log("Upserted quote, invoice, interaction and reminder fixtures")
    console.log("Seed completed successfully!")
    console.log(`Deals for seed user: ${await prisma.deal.count({ where: { userId: user.id } })}`)
    console.log(`Clients for seed user: ${await prisma.client.count({ where: { userId: user.id } })}`)
}

main()
    .catch((e) => {
        console.error(e)
        process.exit(1)
    })
    .finally(async () => {
        await prisma.$disconnect()
    })
