-- Fase 7.2 — Contexto y lecturas por workspace.
--
-- La numeración de documentos y los códigos de producto pasan a ser únicos por
-- workspace. Antes de crear los nuevos índices se reaplica el backfill (por si
-- quedó alguna fila sin workspace entre la 7.1 y esta migración) y se fusionan
-- las secuencias duplicadas conservando el valor mayor.

-- Backfill idempotente: repite el de la 7.1 para cubrir filas creadas con el
-- código anterior. No duplica workspaces ni memberships.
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

UPDATE "clients" c SET "workspaceId" = (
    SELECT m."workspaceId" FROM "memberships" m
    WHERE m."userId" = c."userId" ORDER BY m."createdAt" ASC, m."id" ASC LIMIT 1
) WHERE c."workspaceId" IS NULL AND EXISTS (SELECT 1 FROM "memberships" m WHERE m."userId" = c."userId");

UPDATE "deals" d SET "workspaceId" = (
    SELECT m."workspaceId" FROM "memberships" m
    WHERE m."userId" = d."userId" ORDER BY m."createdAt" ASC, m."id" ASC LIMIT 1
) WHERE d."workspaceId" IS NULL AND EXISTS (SELECT 1 FROM "memberships" m WHERE m."userId" = d."userId");

UPDATE "quotes" q SET "workspaceId" = (
    SELECT m."workspaceId" FROM "memberships" m
    WHERE m."userId" = q."userId" ORDER BY m."createdAt" ASC, m."id" ASC LIMIT 1
) WHERE q."workspaceId" IS NULL AND EXISTS (SELECT 1 FROM "memberships" m WHERE m."userId" = q."userId");

UPDATE "products" p SET "workspaceId" = (
    SELECT m."workspaceId" FROM "memberships" m
    WHERE m."userId" = p."userId" ORDER BY m."createdAt" ASC, m."id" ASC LIMIT 1
) WHERE p."workspaceId" IS NULL AND EXISTS (SELECT 1 FROM "memberships" m WHERE m."userId" = p."userId");

UPDATE "invoices" i SET "workspaceId" = (
    SELECT m."workspaceId" FROM "memberships" m
    WHERE m."userId" = i."userId" ORDER BY m."createdAt" ASC, m."id" ASC LIMIT 1
) WHERE i."workspaceId" IS NULL AND EXISTS (SELECT 1 FROM "memberships" m WHERE m."userId" = i."userId");

UPDATE "interactions" ia SET "workspaceId" = (
    SELECT m."workspaceId" FROM "memberships" m
    WHERE m."userId" = ia."userId" ORDER BY m."createdAt" ASC, m."id" ASC LIMIT 1
) WHERE ia."workspaceId" IS NULL AND EXISTS (SELECT 1 FROM "memberships" m WHERE m."userId" = ia."userId");

UPDATE "reminders" r SET "workspaceId" = (
    SELECT m."workspaceId" FROM "memberships" m
    WHERE m."userId" = r."userId" ORDER BY m."createdAt" ASC, m."id" ASC LIMIT 1
) WHERE r."workspaceId" IS NULL AND EXISTS (SELECT 1 FROM "memberships" m WHERE m."userId" = r."userId");

UPDATE "document_sequences" ds SET "workspaceId" = (
    SELECT m."workspaceId" FROM "memberships" m
    WHERE m."userId" = ds."userId" ORDER BY m."createdAt" ASC, m."id" ASC LIMIT 1
) WHERE ds."workspaceId" IS NULL AND EXISTS (SELECT 1 FROM "memberships" m WHERE m."userId" = ds."userId");

-- Fusiona secuencias duplicadas por (workspaceId, type, year): la fila que se
-- conserva toma el valor máximo y el resto se elimina. Así la nueva unicidad
-- nunca retrocede la numeración.
WITH ranked AS (
    SELECT
        "id",
        ROW_NUMBER() OVER (
            PARTITION BY "workspaceId", "type", "year"
            ORDER BY "value" DESC, "updatedAt" DESC, "id" ASC
        ) AS rn,
        MAX("value") OVER (PARTITION BY "workspaceId", "type", "year") AS max_value
    FROM "document_sequences"
    WHERE "workspaceId" IS NOT NULL
)
UPDATE "document_sequences" ds
SET "value" = r.max_value
FROM ranked r
WHERE ds."id" = r."id" AND r.rn = 1;

WITH ranked AS (
    SELECT
        "id",
        ROW_NUMBER() OVER (
            PARTITION BY "workspaceId", "type", "year"
            ORDER BY "value" DESC, "updatedAt" DESC, "id" ASC
        ) AS rn
    FROM "document_sequences"
    WHERE "workspaceId" IS NOT NULL
)
DELETE FROM "document_sequences" ds
USING ranked r
WHERE ds."id" = r."id" AND r.rn > 1;

-- Comprueba que ningún workspace tenga números de documento o códigos de
-- producto repetidos antes de aplicar la unicidad. Si los hubiera se aborta
-- con un mensaje claro en lugar de reescribir numeración ya emitida.
DO $$
DECLARE
    dup_quotes INT;
    dup_invoices INT;
    dup_products INT;
BEGIN
    SELECT COUNT(*) INTO dup_quotes FROM (
        SELECT 1 FROM "quotes" WHERE "workspaceId" IS NOT NULL
        GROUP BY "workspaceId", "quoteNumber" HAVING COUNT(*) > 1
    ) q;

    SELECT COUNT(*) INTO dup_invoices FROM (
        SELECT 1 FROM "invoices" WHERE "workspaceId" IS NOT NULL
        GROUP BY "workspaceId", "invoiceNumber" HAVING COUNT(*) > 1
    ) i;

    SELECT COUNT(*) INTO dup_products FROM (
        SELECT 1 FROM "products" WHERE "workspaceId" IS NOT NULL
        GROUP BY "workspaceId", "code" HAVING COUNT(*) > 1
    ) p;

    IF dup_quotes > 0 OR dup_invoices > 0 OR dup_products > 0 THEN
        RAISE EXCEPTION
            'Unicidad por workspace bloqueada: cotizaciones duplicadas=%, facturas duplicadas=%, productos duplicados=%',
            dup_quotes, dup_invoices, dup_products;
    END IF;
END $$;

-- Unicidad por workspace: la secuencia y los números de documento pasan a
-- depender del workspace, no del usuario.
DROP INDEX IF EXISTS "document_sequences_userId_type_year_key";
DROP INDEX IF EXISTS "document_sequences_workspaceId_idx";
CREATE UNIQUE INDEX "document_sequences_workspaceId_type_year_key" ON "document_sequences"("workspaceId", "type", "year");
CREATE INDEX "document_sequences_userId_idx" ON "document_sequences"("userId");

DROP INDEX IF EXISTS "quotes_userId_quoteNumber_key";
CREATE UNIQUE INDEX "quotes_workspaceId_quoteNumber_key" ON "quotes"("workspaceId", "quoteNumber");

DROP INDEX IF EXISTS "invoices_userId_invoiceNumber_key";
CREATE UNIQUE INDEX "invoices_workspaceId_invoiceNumber_key" ON "invoices"("workspaceId", "invoiceNumber");

DROP INDEX IF EXISTS "products_userId_code_key";
CREATE UNIQUE INDEX "products_workspaceId_code_key" ON "products"("workspaceId", "code");