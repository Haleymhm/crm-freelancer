import { PrismaClient } from "@prisma/client"
import {
    E2E_BILLING_USER,
    E2E_EMAIL_MEMBER,
    E2E_STAFF_USER,
    E2E_SUSPENDABLE_USER,
    E2E_TEAM_INVITEE,
    E2E_TEAM_OWNER,
    E2E_TEST_USER,
    E2E_UNVERIFIED_USER,
} from "./test-data"

export default async function globalTeardown(): Promise<void> {
    const databaseUrl = process.env.E2E_DATABASE_URL
    if (!databaseUrl) return

    const prisma = new PrismaClient({
        datasources: { db: { url: databaseUrl } },
    })

    try {
        const e2eEmails = [
            E2E_TEST_USER.email,
            E2E_STAFF_USER.email,
            E2E_SUSPENDABLE_USER.email,
            E2E_TEAM_OWNER.email,
            E2E_TEAM_INVITEE.email,
            E2E_BILLING_USER.email,
            E2E_EMAIL_MEMBER.email,
            E2E_UNVERIFIED_USER.email,
        ]
        await prisma.adminAuditLog.deleteMany({
            where: { actorEmail: { in: e2eEmails } },
        })
        await prisma.workspaceAuditLog.deleteMany({
            where: {
                OR: [
                    { actorEmail: { in: e2eEmails } },
                    { targetEmail: { in: e2eEmails } },
                ],
            },
        })
        await prisma.user.deleteMany({ where: { email: { in: e2eEmails } } })
    } finally {
        await prisma.$disconnect()
    }
}
