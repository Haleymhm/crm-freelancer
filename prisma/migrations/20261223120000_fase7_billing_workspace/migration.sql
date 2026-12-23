-- Fase 7.4 — Billing por workspace: historial de suscripciones y asientos.
-- Crea la tabla de eventos de suscripción (historial inmutable de transiciones)
-- y rellena una fotografía de cada suscripción existente antes de cualquier
-- cambio posterior. También cubre workspaces que hubieran quedado sin
-- suscripción para que nunca queden sin plan resoluble.

CREATE TABLE "subscription_events" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "actorId" TEXT,
    "actorEmail" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "previousPlan" "Plan",
    "newPlan" "Plan",
    "previousStatus" "SubscriptionStatus",
    "newStatus" "SubscriptionStatus",
    "previousSeats" INTEGER,
    "newSeats" INTEGER,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "subscription_events_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "subscription_events_workspaceId_createdAt_idx" ON "subscription_events"("workspaceId", "createdAt");
CREATE INDEX "subscription_events_kind_createdAt_idx" ON "subscription_events"("kind", "createdAt");

ALTER TABLE "subscription_events" ADD CONSTRAINT "subscription_events_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Fallback de datos: todo workspace existente debe tener una suscripción. Los
-- workspaces legados que se quedaron sin fila heredan Pro grandfathered, igual
-- que el backfill de la Fase 3.
INSERT INTO "subscriptions" (
    "id",
    "workspaceId",
    "plan",
    "status",
    "currentPeriodStart",
    "currentPeriodEnd",
    "grandfathered",
    "createdAt",
    "updatedAt"
)
SELECT
    md5('fase7_4:subscription:' || w."id"),
    w."id",
    'PRO',
    'ACTIVE',
    date_trunc('month', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC',
    (date_trunc('month', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC') + interval '1 month',
    true,
    now(),
    now()
FROM "workspaces" w
WHERE NOT EXISTS (
    SELECT 1 FROM "subscriptions" s WHERE s."workspaceId" = w."id"
);

-- Historial: conserva una fotografía de cada suscripción vigente al migrar.
INSERT INTO "subscription_events" (
    "id",
    "workspaceId",
    "actorId",
    "actorEmail",
    "kind",
    "previousPlan",
    "newPlan",
    "previousStatus",
    "newStatus",
    "previousSeats",
    "newSeats",
    "metadata",
    "createdAt"
)
SELECT
    md5('fase7_4:event:' || s."id"),
    s."workspaceId",
    NULL,
    'migration:fase7_4',
    'SUBSCRIPTION_MIGRATED',
    NULL,
    s."plan",
    NULL,
    s."status",
    NULL,
    (SELECT count(*)::int FROM "memberships" m WHERE m."workspaceId" = s."workspaceId"),
    jsonb_build_object(
        'grandfathered', s."grandfathered",
        'trialEndsAt', s."trialEndsAt",
        'source', 'fase7_4_backfill'
    ),
    now()
FROM "subscriptions" s
WHERE NOT EXISTS (
    SELECT 1 FROM "subscription_events" e
    WHERE e."workspaceId" = s."workspaceId" AND e."kind" = 'SUBSCRIPTION_MIGRATED'
);
