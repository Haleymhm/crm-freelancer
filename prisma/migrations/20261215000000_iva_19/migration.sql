-- IVA de referencia en Chile: 19 %
ALTER TABLE "quotes" ALTER COLUMN "taxRate" SET DEFAULT 19;
ALTER TABLE "invoices" ALTER COLUMN "taxRate" SET DEFAULT 19;
ALTER TABLE "products" ALTER COLUMN "taxRate" SET DEFAULT 19;

-- Los productos del catálogo son referencias: los que estaban al 16 % pasan al
-- 19 % vigente. Las cotizaciones y facturas históricas conservan su tasa.
UPDATE "products" SET "taxRate" = 19 WHERE "taxRate" = 16;
