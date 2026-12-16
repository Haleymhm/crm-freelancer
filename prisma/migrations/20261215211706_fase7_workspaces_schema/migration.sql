-- CreateEnum
CREATE TYPE "WorkspaceRole" AS ENUM ('OWNER', 'ADMIN', 'MEMBER');

-- AlterTable
ALTER TABLE "clients" ADD COLUMN     "workspaceId" TEXT;

-- AlterTable
ALTER TABLE "deals" ADD COLUMN     "workspaceId" TEXT;

-- AlterTable
ALTER TABLE "document_sequences" ADD COLUMN     "workspaceId" TEXT;

-- AlterTable
ALTER TABLE "interactions" ADD COLUMN     "workspaceId" TEXT;

-- AlterTable
ALTER TABLE "invoices" ADD COLUMN     "workspaceId" TEXT;

-- AlterTable
ALTER TABLE "products" ADD COLUMN     "workspaceId" TEXT;

-- AlterTable
ALTER TABLE "quotes" ADD COLUMN     "workspaceId" TEXT;

-- AlterTable
ALTER TABLE "reminders" ADD COLUMN     "workspaceId" TEXT;

-- CreateTable
CREATE TABLE "workspaces" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "workspaces_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "memberships" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" "WorkspaceRole" NOT NULL DEFAULT 'MEMBER',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "memberships_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invitations" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "role" "WorkspaceRole" NOT NULL DEFAULT 'MEMBER',
    "tokenHash" TEXT NOT NULL,
    "invitedById" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "acceptedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "invitations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "workspaces_slug_key" ON "workspaces"("slug");

-- CreateIndex
CREATE INDEX "memberships_userId_idx" ON "memberships"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "memberships_workspaceId_userId_key" ON "memberships"("workspaceId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "invitations_tokenHash_key" ON "invitations"("tokenHash");

-- CreateIndex
CREATE INDEX "invitations_workspaceId_email_idx" ON "invitations"("workspaceId", "email");

-- CreateIndex
CREATE INDEX "invitations_email_idx" ON "invitations"("email");

-- CreateIndex
CREATE INDEX "clients_workspaceId_idx" ON "clients"("workspaceId");

-- CreateIndex
CREATE INDEX "deals_workspaceId_idx" ON "deals"("workspaceId");

-- CreateIndex
CREATE INDEX "document_sequences_workspaceId_idx" ON "document_sequences"("workspaceId");

-- CreateIndex
CREATE INDEX "interactions_workspaceId_idx" ON "interactions"("workspaceId");

-- CreateIndex
CREATE INDEX "invoices_workspaceId_idx" ON "invoices"("workspaceId");

-- CreateIndex
CREATE INDEX "products_workspaceId_idx" ON "products"("workspaceId");

-- CreateIndex
CREATE INDEX "quotes_workspaceId_idx" ON "quotes"("workspaceId");

-- CreateIndex
CREATE INDEX "reminders_workspaceId_idx" ON "reminders"("workspaceId");

-- AddForeignKey
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_invitedById_fkey" FOREIGN KEY ("invitedById") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clients" ADD CONSTRAINT "clients_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deals" ADD CONSTRAINT "deals_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "interactions" ADD CONSTRAINT "interactions_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reminders" ADD CONSTRAINT "reminders_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_sequences" ADD CONSTRAINT "document_sequences_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill: crea un workspace personal con membership OWNER para cada usuario
-- que todavía no pertenece a ninguno, y lo asocia a todos sus registros de
-- negocio. Es idempotente: la condición NOT EXISTS sobre "memberships" hace que
-- reejecutar la migración no duplique nada, y los UPDATE solo rellenan las
-- filas con "workspaceId" nulo.
--
-- El slug se deriva del nombre normalizado más un sufijo estable del id del
-- propietario (MD5), de modo que dos workspaces con el mismo nombre nunca
-- colisionan y el cálculo es reproducible.
WITH mapeo AS (
    SELECT
        u."id" AS "userId",
        gen_random_uuid()::text AS "workspaceId",
        LEFT(
            COALESCE(NULLIF(BTRIM(u."name"), ''), SPLIT_PART(u."email", '@', 1)),
            80
        ) AS "name",
        LEFT(
            COALESCE(
                NULLIF(
                    TRIM(
                        BOTH '-' FROM
                        REGEXP_REPLACE(
                            TRANSLATE(
                                LOWER(COALESCE(NULLIF(BTRIM(u."name"), ''), SPLIT_PART(u."email", '@', 1))),
                                'áàäâãåéèëêíìïîóòöôõúùüûñç',
                                'aaaaaaeeeeiiiiooooouuuunc'
                            ),
                            '[^a-z0-9]+', '-', 'g'
                        )
                    ),
                    ''
                ),
                'espacio'
            ),
            40
        ) || '-' || SUBSTRING(MD5(u."id") FROM 1 FOR 8) AS "slug",
        u."createdAt" AS "createdAt"
    FROM "users" u
    WHERE NOT EXISTS (
        SELECT 1 FROM "memberships" m WHERE m."userId" = u."id"
    )
),
insertados AS (
    INSERT INTO "workspaces" ("id", "name", "slug", "createdAt", "updatedAt")
    SELECT "workspaceId", "name", "slug", "createdAt", "createdAt"
    FROM mapeo
    RETURNING "id"
)
INSERT INTO "memberships" ("id", "workspaceId", "userId", "role", "createdAt")
SELECT gen_random_uuid()::text, mp."workspaceId", mp."userId", 'OWNER', mp."createdAt"
FROM mapeo mp
JOIN insertados i ON i."id" = mp."workspaceId";

-- Asocia cada registro de negocio con el workspace de su propietario. Se toma
-- la membership más antigua para que el resultado sea determinista si un
-- usuario llegara a tener más de un workspace.
UPDATE "clients" c
SET "workspaceId" = (
    SELECT m."workspaceId" FROM "memberships" m
    WHERE m."userId" = c."userId"
    ORDER BY m."createdAt" ASC, m."id" ASC
    LIMIT 1
)
WHERE c."workspaceId" IS NULL
  AND EXISTS (SELECT 1 FROM "memberships" m WHERE m."userId" = c."userId");

UPDATE "deals" d
SET "workspaceId" = (
    SELECT m."workspaceId" FROM "memberships" m
    WHERE m."userId" = d."userId"
    ORDER BY m."createdAt" ASC, m."id" ASC
    LIMIT 1
)
WHERE d."workspaceId" IS NULL
  AND EXISTS (SELECT 1 FROM "memberships" m WHERE m."userId" = d."userId");

UPDATE "quotes" q
SET "workspaceId" = (
    SELECT m."workspaceId" FROM "memberships" m
    WHERE m."userId" = q."userId"
    ORDER BY m."createdAt" ASC, m."id" ASC
    LIMIT 1
)
WHERE q."workspaceId" IS NULL
  AND EXISTS (SELECT 1 FROM "memberships" m WHERE m."userId" = q."userId");

UPDATE "products" p
SET "workspaceId" = (
    SELECT m."workspaceId" FROM "memberships" m
    WHERE m."userId" = p."userId"
    ORDER BY m."createdAt" ASC, m."id" ASC
    LIMIT 1
)
WHERE p."workspaceId" IS NULL
  AND EXISTS (SELECT 1 FROM "memberships" m WHERE m."userId" = p."userId");

UPDATE "invoices" i
SET "workspaceId" = (
    SELECT m."workspaceId" FROM "memberships" m
    WHERE m."userId" = i."userId"
    ORDER BY m."createdAt" ASC, m."id" ASC
    LIMIT 1
)
WHERE i."workspaceId" IS NULL
  AND EXISTS (SELECT 1 FROM "memberships" m WHERE m."userId" = i."userId");

UPDATE "interactions" ia
SET "workspaceId" = (
    SELECT m."workspaceId" FROM "memberships" m
    WHERE m."userId" = ia."userId"
    ORDER BY m."createdAt" ASC, m."id" ASC
    LIMIT 1
)
WHERE ia."workspaceId" IS NULL
  AND EXISTS (SELECT 1 FROM "memberships" m WHERE m."userId" = ia."userId");

UPDATE "reminders" r
SET "workspaceId" = (
    SELECT m."workspaceId" FROM "memberships" m
    WHERE m."userId" = r."userId"
    ORDER BY m."createdAt" ASC, m."id" ASC
    LIMIT 1
)
WHERE r."workspaceId" IS NULL
  AND EXISTS (SELECT 1 FROM "memberships" m WHERE m."userId" = r."userId");

UPDATE "document_sequences" ds
SET "workspaceId" = (
    SELECT m."workspaceId" FROM "memberships" m
    WHERE m."userId" = ds."userId"
    ORDER BY m."createdAt" ASC, m."id" ASC
    LIMIT 1
)
WHERE ds."workspaceId" IS NULL
  AND EXISTS (SELECT 1 FROM "memberships" m WHERE m."userId" = ds."userId");