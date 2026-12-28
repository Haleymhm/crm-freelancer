-- CreateEnum
CREATE TYPE "EmailSendStatus" AS ENUM ('PENDING', 'SENT', 'DELIVERED', 'DELAYED', 'BOUNCED', 'COMPLAINED', 'FAILED');

-- AlterTable
ALTER TABLE "email_sends" ADD COLUMN     "bouncedAt" TIMESTAMP(3),
ADD COLUMN     "complainedAt" TIMESTAMP(3),
ADD COLUMN     "deliveredAt" TIMESTAMP(3),
ADD COLUMN     "error" TEXT,
ADD COLUMN     "lastEventAt" TIMESTAMP(3),
ADD COLUMN     "lastEventType" TEXT,
ADD COLUMN     "provider" TEXT,
ADD COLUMN     "providerMessageId" TEXT,
ADD COLUMN     "status" "EmailSendStatus" NOT NULL DEFAULT 'PENDING',
ADD COLUMN     "subject" TEXT,
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- Los registros históricos corresponden a envíos ya procesados antes del
-- seguimiento de estado; se marcan como enviados.
UPDATE "email_sends" SET "status" = 'SENT';

ALTER TABLE "email_sends" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- CreateIndex
CREATE UNIQUE INDEX "email_sends_providerMessageId_key" ON "email_sends"("providerMessageId");

-- CreateIndex
CREATE INDEX "email_sends_status_createdAt_idx" ON "email_sends"("status", "createdAt");
