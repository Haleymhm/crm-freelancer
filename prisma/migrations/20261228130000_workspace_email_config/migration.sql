-- CreateEnum
CREATE TYPE "WorkspaceEmailProvider" AS ENUM ('RESEND', 'GMAIL_SMTP', 'SMTP');

-- CreateEnum
CREATE TYPE "EmailConfigSource" AS ENUM ('PLATFORM', 'WORKSPACE');

-- AlterTable
ALTER TABLE "email_sends" ADD COLUMN     "configSource" "EmailConfigSource" NOT NULL DEFAULT 'PLATFORM',
ADD COLUMN     "emailConfigId" TEXT,
ADD COLUMN     "fromEmail" TEXT;

-- CreateTable
CREATE TABLE "workspace_email_configs" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "provider" "WorkspaceEmailProvider" NOT NULL,
    "fromEmail" TEXT NOT NULL,
    "fromName" TEXT,
    "replyTo" TEXT,
    "resendApiKeyEncrypted" TEXT,
    "resendWebhookSecretEncrypted" TEXT,
    "smtpHost" TEXT,
    "smtpPort" INTEGER,
    "smtpSecure" BOOLEAN NOT NULL DEFAULT true,
    "smtpUser" TEXT,
    "smtpPasswordEncrypted" TEXT,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "lastVerifiedAt" TIMESTAMP(3),
    "lastError" TEXT,
    "lastErrorAt" TIMESTAMP(3),
    "createdById" TEXT NOT NULL,
    "updatedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "workspace_email_configs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "workspace_email_configs_workspaceId_key" ON "workspace_email_configs"("workspaceId");

-- CreateIndex
CREATE INDEX "email_sends_emailConfigId_idx" ON "email_sends"("emailConfigId");

-- AddForeignKey
ALTER TABLE "workspace_email_configs" ADD CONSTRAINT "workspace_email_configs_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "email_sends" ADD CONSTRAINT "email_sends_emailConfigId_fkey" FOREIGN KEY ("emailConfigId") REFERENCES "workspace_email_configs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

