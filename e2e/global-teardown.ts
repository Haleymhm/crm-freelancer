import { PrismaClient } from "@prisma/client"
import { E2E_STAFF_USER, E2E_TEST_USER } from "./test-data"

export default async function globalTeardown(): Promise<void> {
    const databaseUrl = process.env.E2E_DATABASE_URL
    if (!databaseUrl) return

    const prisma = new PrismaClient({
        datasources: { db: { url: databaseUrl } },
    })

    try {
        await prisma.adminAuditLog.deleteMany({
            where: { actorEmail: { in: [E2E_STAFF_USER.email, E2E_TEST_USER.email] } },
        })
        await prisma.user.deleteMany({
            where: { email: { in: [E2E_TEST_USER.email, E2E_STAFF_USER.email] } },
        })
    } finally {
        await prisma.$disconnect()
    }
}
