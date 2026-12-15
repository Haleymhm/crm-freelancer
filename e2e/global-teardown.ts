import { PrismaClient } from "@prisma/client"
import { E2E_TEST_USER } from "./test-data"

export default async function globalTeardown(): Promise<void> {
    const databaseUrl = process.env.E2E_DATABASE_URL
    if (!databaseUrl) return

    const prisma = new PrismaClient({
        datasources: { db: { url: databaseUrl } },
    })

    try {
        await prisma.user.deleteMany({
            where: { email: E2E_TEST_USER.email },
        })
    } finally {
        await prisma.$disconnect()
    }
}
