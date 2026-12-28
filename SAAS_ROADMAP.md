# Roadmap SaaS — CRM Freelancer

> **Estado:** en implementación — Fases 3, 6 y 7 (incluida 7.4) completadas; Fase 2 implementada en código (incluido el correo propio por workspace 7.5; pendiente configurar dominio/Resend y verificar entrega real en producción); Fases 1, 4, 5, 8 y 9 pendientes (28-dic-2026)
> **Última actualización:** 28 de diciembre de 2026
> **Estrategia:** llegar a ingresos recurrentes con un MVP mono-usuario y añadir equipos/workspaces después.
> **Documentos relacionados:** [`PRD.md`](PRD.md), [`REVISION.md`](REVISION.md), [`README.md`](README.md)

---

## 1. Resumen ejecutivo

El CRM ya tiene la base técnica de un SaaS: registro, autenticación con verificación obligatoria en producción, correo transaccional abstraído (`resend`/`smtp`/`mock`) con configuración propia por workspace (Resend, Gmail SMTP o SMTP genérico, secretos cifrados AES-256-GCM y fallback a plataforma), aislamiento de datos por `Workspace` (con flag `WORKSPACES`), planes y cuotas, administración, equipos, rate limiting, PDFs, reportes, CI y pruebas E2E. Las Fases 3, 6 y 7 están completas y la Fase 2 está implementada en código (falta configurar el dominio en Resend de plataforma y validar la entrega real). Lo que falta para operar como SaaS de pago es la capa de negocio y operación pendiente: **despliegue productivo, cobro recurrente, onboarding y cumplimiento**.

La ruta propuesta evita un “big bang”. Cada fase:

- se despliega de forma independiente;
- deja la aplicación funcionando y vendible;
- añade una capacidad visible para el usuario o para el negocio;
- es reversible;
- tiene criterios de aceptación y una métrica asociada.

**Orden recomendado:** despliegue → correo → planes → cobro → onboarding → administración → equipos → retención → cumplimiento.

**Duración estimada:** 16–20 semanas de una persona a tiempo completo, o 6–9 meses a tiempo parcial. Las fases 1–4 son las que permiten cobrar; las fases 5–9 aumentan conversión, retención y ticket.

---

## 2. Punto de partida

> **Nota histórica:** esta sección describe el diagnóstico inicial previo a las Fases 3, 6 y 7. El estado vigente está en la cabecera y en cada fase.

| Capacidad | Estado inicial del diagnóstico | Necesario para SaaS | Fase |
|---|---|---|---|
| Despliegue | Local; sin staging, backups ni monitoreo | Producción, staging, dominio, backups y alertas | 1 |
| Correo | Gmail SMTP personal; límite ~500/día | Proveedor transaccional con dominio propio | 2 |
| Planes y límites | No existen | Free/Pro/Agency y cuotas por plan | 3 |
| Cobro | No existe | Stripe, trial, portal, webhooks | 4 |
| Onboarding | Registro y uso libre | Activación guiada y analítica de embudo | 5 |
| Administración | Acceso directo a la base | Backoffice, soporte y antiabuso | 6 |
| Equipos | `User` es el tenant | Workspaces, miembros y roles | 7 |
| Retención | No existe | Dunning, planes anuales, expansión | 8 |
| Cumplimiento | Hardening básico | Exportar/eliminar datos, 2FA, auditoría | 9 |

**Decisión clave (plan original):** durante las fases 1–6 el tenant seguía siendo el `User`, y la migración a `Workspace` se planificó en la fase 7 con estrategia *expand → backfill → contract*, sin romper datos ni URLs. En la implementación, la Fase 3 ya adjuntó `Subscription` al `Workspace` y la Fase 7 migró el tenant activo a `Workspace` con backfill idempotente.

---

## 3. Principios de ejecución

1. **Una fase = un despliegue.** No se mezclan fases en el mismo release.
2. **Migraciones compatibles hacia atrás.** Primero se añade, luego se rellena, luego se elimina. Nunca un `DROP` en el mismo deploy que cambia el código.
3. **Feature flags para lo riesgoso.** `BILLING_ENFORCEMENT`, `WORKSPACES`, `NEW_EMAIL_PROVIDER` deben poder apagarse sin revertir el deploy.
4. **Aplicación estricta en servidor.** Los límites de plan no se validan solo en la UI.
5. **Cada fase añade pruebas.** Unitarias para reglas de negocio y E2E para el flujo crítico nuevo.
6. **Cada fase actualiza documentación.** `PRD.md`, `README.md` y este roadmap.
7. **Nada de reescrituras.** Se evoluciona el monolito Next.js actual.
8. **Métrica antes que funcionalidad.** Si una fase no mueve una métrica, se replantea.

---

## 4. Arquitectura objetivo

```text
Navegador
   │
   ▼
Next.js 16 en Vercel
   ├─ Auth.js (JWT, verificación de email, 2FA)
   ├─ Route Handlers (API)
   ├─ Prisma ORM
   ├─ Stripe (Checkout, Customer Portal, Webhooks)
   ├─ Resend (correo transaccional)
   ├─ Sentry (errores) + uptime monitor
   └─ PostHog o Plausible (product analytics)
   │
   ▼
PostgreSQL en Neon
   ├─ Producción con PITR
   ├─ Staging con branch de Neon
   └─ Preview por pull request (opcional)
```

### Entornos

| Entorno | Rama | Base de datos | Stripe | Correo |
|---|---|---|---|---|
| Local | cualquiera | Postgres local o Neon dev | Test | Mock/SMTP |
| Preview | PR | Neon branch por PR | Test | Mock |
| Staging | `develop` | Neon staging | Test | Resend test |
| Producción | `main` | Neon producción | Live | Resend |

### CI/CD

- Se mantiene el workflow actual (`tsc`, lint, Vitest, auditoría, E2E con PostgreSQL 16).
- Se añade un workflow de release: `prisma migrate deploy` **antes** del deploy de la app, con lock y rollback documentado.
- El deploy de la app corre en Vercel; las migraciones no deben ejecutarse en el build si hay más de una instancia.
- Cada release exige backup previo si incluye migración destructiva.

---

## 5. Modelo de negocio (hipótesis a validar)

> Los precios son un punto de partida en CLP. Se validan con 10–15 entrevistas y con los primeros clientes antes de fijarlos.

| Plan | Precio | Límites | Público |
|---|---|---|---|
| **Free** | $0 | 1 usuario, 5 clientes, 3 cotizaciones/mes, 1 factura/mes, 20 correos/mes | Prueba y freelancers ocasionales |
| **Pro** | $9.900/mes | 1 usuario, clientes ilimitados, 100 cotizaciones/mes, 50 facturas/mes, 500 correos/mes | Freelancer activo |
| **Agency** | $4.900/asiento/mes | Hasta 5 asientos (tope $24.500/mes), documentos ilimitados, 2.000 correos/mes, soporte prioritario | Agencias pequeñas |

Reglas comerciales:

- **Trial de 14 días sin tarjeta** con límites de Pro; al terminar cae a Free.
- **Grandfathering:** los primeros usuarios se mantienen en Pro sin cobro durante 3–6 meses.
- **Avisos al 80% y 100%** de cada cuota, con CTA de upgrade.
- **Cobro por asiento:** Agency cuesta $4.900 por asiento/mes con un mínimo de 1 asiento y un máximo de 5 (un workspace equipo paga según sus miembros activos). Pro y Free son de precio plano.
- **Impuestos:** precios en CLP; el IVA (19%) se muestra y se factura según la normativa chilena.
- **Facturación electrónica:** Stripe cobra, pero la emisión de DTE (boleta/factura) se resuelve con un proveedor tipo OpenFactura/LibreDTE o con proceso manual asistido.

---

## 6. Roadmap por fases

---

### Fase 1 — Fundaciones y primer despliegue vendible

**Duración:** 2 semanas
**Valor:** el producto deja de ser un proyecto local y pasa a ser una aplicación pública, estable y respaldada que se puede mostrar y cobrar manualmente.

#### Decisiones previas (días 1–2)

- ICP: freelancers y agencias pequeñas de servicios en Chile.
- Precios y límites de la sección 5.
- Stack operativo: Vercel + Neon + Stripe + Resend + Sentry.
- Entidad legal, términos, privacidad y política de cancelación.
- Métrica norte: cuentas activas semanales que emiten al menos una cotización o factura.

#### Alcance atómico

1. Crear proyecto en Vercel y bases Neon de producción y staging.
2. Configurar dominio propio, HTTPS y variables de entorno por entorno.
3. Separar entornos: local, preview, staging, producción; secretos fuera del repositorio.
4. Añadir workflow de release con `prisma migrate deploy` y rollback documentado.
5. Activar backups: PITR de Neon + dump lógico diario; probar una restauración en staging.
6. Integrar Sentry (servidor y cliente), uptime monitor y alertas a correo/Slack.
7. Endurecer producción: `REQUIRE_EMAIL_VERIFICATION=true`, seed bloqueado, credenciales de demo fuera de producción.
8. Cerrar deuda crítica: CSP duplicada/HSTS en dev (R-25), `@types/node` alineado con Node 22 (R-39) y helpers `withAuth`/`apiError` si se priorizan (R-15).
9. Publicar páginas legales: términos, privacidad y cookies.
10. Crear runbook: deploy, rollback, incidente, restauración y contacto.

#### Criterios de aceptación

- Un usuario nuevo se registra, verifica su email y usa el CRM en producción.
- El deploy desde `develop` a staging y desde `main` a producción funciona sin pasos manuales.
- Un rollback de aplicación se ejecuta en menos de 10 minutos.
- Una restauración de backup se prueba en staging y queda documentada.
- Sentry registra un error forzado y la alerta llega.
- Uptime monitor detecta una caída simulada.

#### Riesgos

- Migraciones ejecutadas en el build con múltiples instancias. Mitigación: release step separado.
- Backups no probados. Mitigación: simulacro obligatorio antes de cerrar la fase.

---

### Fase 2 — Correo transaccional confiable

**Estado:** implementada en código (28-dic-2026); pendiente configurar el dominio verificado en Resend y validar la entrega real en producción.

**Duración:** 1 semana
**Valor:** la verificación de cuenta, el reset de contraseña y el envío de cotizaciones/facturas llegan de forma confiable y sin el límite de Gmail.

#### Alcance atómico

1. Abstraer el transporte en `src/lib/email/` con proveedores `smtp`, `resend` y `mock`; seleccionar con `EMAIL_TRANSPORT`.
2. Configurar Resend, dominio verificado y registros SPF, DKIM y DMARC.
3. Migrar plantillas actuales a `EMAIL_FROM` del dominio del producto; usar `replyTo` con el email del usuario.
4. Exigir verificación de email en producción y añadir reenvío con rate limit.
5. Completar plantillas: verificación, reset, bienvenida, cotización y factura.
6. Manejar rebotes y quejas (webhook del proveedor) y registrar el estado del envío.
7. Mantener el modo mock para E2E y desarrollo.
8. Pruebas: selección de proveedor, permisos, plantillas y flujo de reenvío.

#### Resultados y verificación

- `src/lib/email/` separa configuración/selección de proveedor, envío (`resend`, `smtp`, `mock`), tipos de cuota, seguimiento y firma de webhook; `EMAIL_TRANSPORT` selecciona el proveedor y `EMAIL_FROM` fija el remitente del dominio.
- Resend usa la API REST con `from`, `to`, `subject`, `html`, `text`, `reply_to` y adjuntos base64. El `replyTo` de cotizaciones, facturas y correos manuales es el email del usuario autenticado.
- `EmailSend` se amplió con `status` (`EmailSendStatus`), `provider`, `providerMessageId` único, `subject`, `error`, último evento y marcas de entrega/rebote/queja (migración `20261228120000_fase2_email_transaccional`). Solo los envíos facturables (`quote`, `invoice`, `manual`, `test`) consumen cuota; autenticación e invitaciones se registran sin descontar cupo.
- `POST /api/webhooks/resend` valida la firma Svix con ventana de tiempo y actualiza estados de forma idempotente; un `messageId` desconocido, un evento repetido o uno fuera de orden no rompe el webhook.
- Verificación obligatoria en producción por defecto (`REQUIRE_EMAIL_VERIFICATION=false` solo como escape explícito), reenvío en `POST /api/auth/reenviar-verificacion` con rate limit por IP y por correo, UI en login/verificación y plantilla de bienvenida best-effort.
- Transporte `mock` habilitado para desarrollo/tests y E2E (`E2E=true` + `EMAIL_TRANSPORT=mock`), sin depender de `GMAIL_APP_PASSWORD`.
- Pruebas: selección de proveedor, permisos, envío Resend con `replyTo`/adjuntos, plantillas, firma y transiciones del webhook, seguimiento de envíos y flujo de reenvío; E2E de login sin verificar y reenvío. Suite actual: 294 pruebas unitarias y 32 E2E en `crm_e2e`, más `tsc --noEmit`, `lint`, `build`, `prisma validate` y `git diff --check`.
- Pendiente de aceptación en producción: publicar SPF/DKIM/DMARC, configurar `RESEND_API_KEY`/`RESEND_WEBHOOK_SECRET`/`EMAIL_FROM`/`EMAIL_CONFIG_ENCRYPTION_KEY` reales y comprobar la entrega a Gmail, Outlook y un dominio corporativo.

#### Evolución 2.1 — Correo propio por workspace (7.5)

**Estado:** completada (28-dic-2026). Especificación: [`WORKSPACE_EMAIL.md`](WORKSPACE_EMAIL.md).

- Cada workspace puede guardar una configuración propia (`workspace_email_configs`) con proveedor `RESEND`, `GMAIL_SMTP` o `SMTP`, remitente, `replyTo` y secretos cifrados con AES-256-GCM (`EMAIL_CONFIG_ENCRYPTION_KEY`, 32 bytes en base64). Los secretos nunca se devuelven en API, UI, logs ni auditoría.
- `OWNER`/`ADMIN` gestionan `/ajustes/correo`, `GET/PUT/DELETE /api/ajustes/correo` y `POST /api/ajustes/correo/test`; `MEMBER` recibe `403` y la impersonación bloquea cambios y pruebas. Rate limits propios y auditoría `EMAIL_CONFIG_UPDATED`/`TESTED`/`REMOVED`.
- La resolución por `kind` usa workspace para `quote`, `invoice`, `manual`, `test` e `invitation`, con fallback a plataforma solo si no hay configuración activa (sin fallback silencioso ante fallos); autenticación (`auth_*`) siempre usa plataforma. Cuotas sin cambios (`quote`, `invoice`, `manual`, `test`).
- Resend propio usa `POST /api/webhooks/resend/[configId]` firmado por configuración y aislado por tenant. SMTP de workspace exige TLS, hosts públicos, puertos 25/465/587/2525 y resuelve DNS en cada conexión rechazando IPs privadas/reservadas.
- Migración aditiva `20261228130000_workspace_email_config` (tabla, enums y columnas `configSource`/`emailConfigId`/`fromEmail` en `email_sends`). Pruebas nuevas: cifrado, validación SMTP/SSRF, resolución por tipo, seguimiento, webhook por configuración, API, permisos, UI y E2E de configuración Gmail, bloqueo de `MEMBER`, envío de cotización con identidad del workspace, autenticación por plataforma y vuelta a plataforma.

#### Criterios de aceptación

- Un email de verificación y uno de reset llegan a Gmail, Outlook y un dominio corporativo.
- El correo de una cotización sale con el dominio del producto y `replyTo` del usuario.
- Producción no depende de `GMAIL_APP_PASSWORD`.
- Rebotes y quejas quedan registrados y no rompen el flujo.

#### Riesgos

- Reputación del dominio nuevo. Mitigación: calentamiento gradual y límites por plan.
- Abuso de envío. Mitigación: cuota por usuario y verificación previa.

---

### Fase 3 — Planes, cuotas y entitlements

**Estado:** completada (23-dic-2026).

**Duración:** 1,5 semanas
**Valor:** el producto se puede empaquetar y vender manualmente; los costos quedan acotados y aparece el primer camino de upgrade.

#### Alcance atómico

1. Definir `Plan` (`FREE`, `PRO`, `AGENCY`) y la tabla de límites en `src/lib/billing/plans.ts`.
2. Añadir `Subscription` (plan, estado, trial, periodo) sin Stripe todavía.
3. Crear `src/lib/billing/entitlements.ts` y `src/lib/usage.ts` para resolver plan y consumo.
4. Aplicar límites en servidor en clientes, cotizaciones, facturas, productos, correos y exportaciones.
5. Respuesta uniforme `402 LIMIT_REACHED` con `limit`, `used`, `plan` y CTA.
6. UI: página `/precios`, indicador de uso en el dashboard y modal de upgrade.
7. Asignación manual de planes para los primeros clientes (staff/DB).
8. Pruebas unitarias de entitlements y E2E de límite alcanzado.

**Plan de ejecución en tres subfases atómicas**

1. **3.1 — Modelo, planes y entitlements:** `Plan` (`FREE`, `PRO`, `AGENCY`), `Subscription` (plan, estado, trial y periodo), `UsageEvent` para exportaciones y `workspaceId` en `email_sends`; módulos puros `plans.ts` y `entitlements.ts`, resolución de plan efectivo con trial de 14 días y migración con backfill de grandfathered.
2. **3.2 — Enforcement y asignación manual:** `usage.ts` con conteo por workspace y ventana mensual; límites en clientes, cotizaciones, facturas, productos, correos, exportaciones y miembros; respuesta `402 LIMIT_REACHED` uniforme con `limit`, `used`, `plan` y CTA; asignación manual por backoffice (`CAMBIAR_PLAN`) y script `pnpm plan`.
3. **3.3 — UI y cierre:** página `/precios`, indicador de uso en el dashboard con avisos al 80% y 100%, modal de upgrade, pruebas unitarias y E2E de límite alcanzado y upgrade manual; documentación cerrada.

**Decisiones de diseño (cerradas)**

- La `Subscription` se adjunta al `Workspace` desde ya, aunque la Fase 7.4 la describía inicialmente sobre `User`: los datos y el equipo ya son del workspace (7.2/7.3) y así la cuota es compartida por el tenant sin una migración extra. La 7.4 solo tendrá que conectar Stripe y ajustar asientos.
- Cada workspace tiene exactamente una suscripción. Los workspaces existentes al aplicar la migración quedan grandfathered en `PRO` activo; los nuevos arrancan con una prueba de 14 días de `PRO` (`TRIALING`) y al caducar resuelven como `FREE` sin borrar datos. Los límites siempre bloquean escrituras nuevas, nunca lecturas.
- Límites por plan: `FREE` 1 miembro, 5 clientes, 3 cotizaciones/mes, 1 factura/mes, 5 productos, 20 correos/mes y 3 exportaciones/mes; `PRO` 1 miembro, clientes/productos ilimitados, 100 cotizaciones/mes, 50 facturas/mes, 500 correos/mes y 100 exportaciones/mes; `AGENCY` hasta 5 miembros, documentos, clientes, productos y exportaciones ilimitados y 2.000 correos/mes. La tabla final vive en `plans.ts`.
- Las cuotas mensuales usan el mes calendario UTC y se cuentan por `workspaceId`, incluso con `WORKSPACES` apagado, porque el plan es del tenant. La cuota diaria antiabuso de 50 correos/24 h sigue existiendo como techo de seguridad independiente del plan.
- La respuesta de límite es siempre `402` con `code: "LIMIT_REACHED"`, `resource`, `plan`, `limit`, `used` y `cta: { label, href: "/precios" }`. El límite de miembros se aplica al invitar y al aceptar una invitación.
- La asignación manual cambia el plan a `ACTIVE`, limpia trial y grandfathering y queda auditada en `admin_audit_logs` como `PLAN_CHANGED`. El trial se muestra con días restantes en la UI.

**Resultados y verificación**

- `plans.ts` define `FREE`, `PRO` y `AGENCY` con límites y precios CLP; `entitlements.ts` concentra trial de 14 días (`PRO` `TRIALING`), resolución del plan efectivo, cuotas y payload `402 LIMIT_REACHED`; `usage.ts` cuenta consumo mensual UTC por workspace y registra `UsageEvent`.
- Migración `20261216150000_fase3_planes_cuotas` aplicada en desarrollo y `crm_e2e`: crea `subscriptions`, `usage_events` y `email_sends`, y deja Pro grandfathered a los workspaces existentes. La migración `20261223120000_fase7_billing_workspace` (Fase 7.4) añade `subscription_events`, la fotografía de suscripciones existentes y el fallback de workspaces sin suscripción.
- Límites aplicados en servidor en clientes, cotizaciones, facturas, productos, correos, exportaciones y miembros (al invitar y al aceptar), con respuesta uniforme `402` (`code`, `resource`, `plan`, `limit`, `used`, `cta`). La cuota diaria antiabuso de 50 correos/24 h sigue como techo independiente.
- Asignación manual: `CAMBIAR_PLAN` en el backoffice (auditado en `admin_audit_logs`) y script `pnpm plan list|show|set|history <email>`. Ambos registran el cambio en `subscription_events` en la misma transacción.
- UI: página `/precios` con comparativa y CTA, `BillingUsageCard` en el dashboard con avisos al 80% y 100%, `UpgradeDialog` y detalle de plan con historial en el backoffice. Los formularios y la exportación de reportes reconocen `402 LIMIT_REACHED` con un aviso y enlace a `/precios` en vez de mostrar el error crudo.
- Pruebas: unitarias de planes, precios por asiento, entitlements, payload 402, reconocimiento en cliente y asignación por workspace; E2E de límite alcanzado en API, aviso en dashboard/exportación y asignación manual de Pro. Verificado al cerrar la fase con 185/185 Vitest y 25/25 E2E en `crm_e2e`, `tsc --noEmit`, `lint`, `build`, `prisma validate` y `git diff --check`. Estado actual de la suite: 189/189 Vitest y 26/26 E2E.

#### Criterios de aceptación

- Los límites se aplican aunque se llame directamente a la API.
- El usuario ve cuánto lleva usado y qué pasa al llegar al 100%.
- Un usuario Free puede pasar a Pro manualmente sin tocar código.
- Los usuarios existentes quedan grandfathered con un plan definido.

#### Riesgos

- Límites demasiado duros que frenan la adopción. Mitigación: avisos al 80%, límites generosos en correo y grandfathering.

---

### Fase 4 — Cobro recurrente con Stripe y facturación chilena

**Duración:** 2,5 semanas (4a: 1,5; 4b: 1)
**Valor:** ingresos recurrentes y autoservicio real: el usuario puede pagar, cambiar de plan y cancelar sin intervención manual.

#### 4a — Stripe

1. Instalar SDK y configurar claves, precios y webhook secret por entorno.
2. Añadir campos de suscripción: `stripeCustomerId`, `stripeSubscriptionId`, estado, periodo y cancelación.
3. Crear `src/lib/billing/stripe.ts` y `WebhookEvent` para idempotencia.
4. Implementar `/api/stripe/checkout`, `/api/stripe/portal` y `/api/stripe/webhook` con verificación de firma y body raw.
5. Sincronizar estados: `TRIALING`, `ACTIVE`, `PAST_DUE`, `CANCELED`; aplicar gracia y downgrade.
6. UI: `/ajustes/facturacion`, botones de upgrade en `/precios` y pantalla de éxito/cancelación.
7. Pruebas: firma, idempotencia, replay de webhooks, transiciones de entitlement y E2E con Stripe test mode/test clock.

#### 4b — Cumplimiento tributario chileno

1. Decidir proveedor de DTE (OpenFactura, LibreDTE u otro) o proceso manual asistido.
2. Guardar RUT y razón social del cliente; validar formato.
3. Emitir boleta/factura electrónica al pagar; reintentar y registrar estado.
4. Configurar IVA 19% y moneda CLP en Stripe.
5. Documentar el flujo contable y de conciliación.

#### Criterios de aceptación

- Un usuario puede suscribirse, cambiar de plan y cancelar desde la UI.
- Los webhooks duplicados no duplican cargos ni cambios de plan.
- Un pago fallido entra en gracia y luego downgrade, sin perder datos.
- Cada pago genera el documento tributario correspondiente o queda en cola con alerta.

#### Riesgos

- Complejidad de DTE/SII. Mitigación: proveedor externo y fase 4b separada.
- Webhooks perdidos. Mitigación: idempotencia, reintentos y alerta de fallos.

---

### Fase 5 — Onboarding y activación

**Duración:** 1,5 semanas
**Valor:** más usuarios llegan al momento de valor (primera cotización/factura), lo que aumenta la conversión de trial a pago.

#### Alcance atómico

1. Checklist de activación: verificar email → crear cliente → crear deal → crear cotización → enviarla → crear factura.
2. Persistir el progreso (`OnboardingProgress`) o derivarlo de los datos existentes.
3. Mejorar estados vacíos con una acción principal clara en cada módulo.
4. Añadir datos de ejemplo opcionales y una acción para eliminarlos.
5. Secuencia de bienvenida (3 correos) con enlace de baja para contenido no transaccional.
6. Instrumentar eventos: registro, verificación, primer cliente, primer deal, primera cotización, primer envío, primera factura, upgrade.
7. Dashboard de embudo y activación.

#### Criterios de aceptación

- Un usuario nuevo sabe qué hacer en los primeros 5 minutos.
- El embudo se puede medir de registro a primera factura.
- La tasa de activación queda registrada como línea base.
- El onboarding se puede omitir sin bloquear el producto.

#### Riesgos

- Onboarding demasiado largo. Mitigación: máximo 5 pasos, skippable y medido.

---

### Fase 6 — Administración, soporte y antiabuso

**Duración:** 1,5 semanas (4 subfases)
**Valor:** se puede operar el negocio y atender clientes sin acceso directo a la base; se reducen abusos y fraude.

> **Nota de secuencia:** esta fase se inicia antes de la Fase 4 porque el backoffice no necesita cobro para aportar valor. Las vistas de plan y suscripción se añaden cuando existan `Subscription` y Stripe; hasta entonces el detalle de usuario muestra uso y estado de cuenta.

#### 6.1 — Rol de staff, auditoría y backoffice de lectura

**Estado:** completada (15-dic-2026).

1. `UserRole` (`USER`/`STAFF`), `User.lastLoginAt` y modelo `AdminAuditLog` con índices por fecha y usuario objetivo.
2. Rol en la sesión JWT y guardia de servidor (`requireStaff`): `/admin` exige staff consultando la base de datos; el resto de usuarios se redirige al dashboard.
3. Panel `/admin`: métricas globales (usuarios, verificados, activos 7 días, nuevos del mes, documentos) y listado paginado con búsqueda por email, nombre o RUT.
4. Detalle `/admin/usuarios/[id]`: datos de cuenta, verificación, último acceso, uso (clientes, deals, cotizaciones, facturas, productos) y auditoría del usuario.
5. Registro de auditoría al consultar un usuario, con actor, objetivo, IP y fecha.
6. Script `pnpm admin promote|demote|list <email>` para designar staff sin SQL manual.
7. Pruebas: 5 unitarias nuevas (65 totales) y 2 E2E de control de acceso (9 totales), con migración `20261215183710_admin_staff_audit` aplicada en `crm_e2e`.

**Refinamiento de alcance (23-dic-2026):** la sesión `STAFF` muestra únicamente el enlace **Administración** (`/admin`), sin selector de workspace; cualquier ruta del CRM o de cuenta la redirige a `/admin` y las APIs del CRM responden `403`, salvo `/api/admin/*`, `/api/auth/*`, `/api/health` y `/api/registro`. Durante la impersonación la sesión opera como `USER` y usa el menú, las páginas y las APIs del usuario objetivo.

#### 6.2 — Acciones de soporte

**Estado:** completada (15-dic-2026).

1. Suspender y reactivar cuentas: `User.suspendedAt` y `suspensionReason`; el login rechaza la cuenta, el JWT se invalida y el layout corta la sesión en la siguiente navegación.
2. Revocar sesiones activas incrementando `tokenVersion`.
3. Reenviar la verificación de email y generar un enlace de restablecimiento asistido (token de un solo uso, 60 minutos) para compartir por un canal seguro.
4. Notas internas por usuario (`AdminUserNote`) con autor y fecha.
5. Acciones expuestas solo desde el detalle en `/admin`, con reglas que impiden suspender la propia cuenta, suspender a otro staff o revocar la propia sesión.
6. Auditoría de cada acción con actor, objetivo, IP y metadatos (`USER_SUSPENDED`, `USER_REACTIVATED`, `SESSIONS_REVOKED`, `VERIFICATION_RESENT`, `PASSWORD_RESET_LINK`, `NOTE_ADDED`).
7. Pruebas: 7 unitarias nuevas (72 totales) y 2 E2E de soporte (11 totales), con migración `20261215192931_admin_support_actions` aplicada en `crm_e2e`.

#### 6.3 — Impersonación controlada

**Estado:** completada (15-dic-2026).

1. Iniciar impersonación solo desde el detalle del usuario, con motivo obligatorio (mínimo 10 caracteres) y validado también en el servidor.
2. La sesión adopta la identidad del usuario objetivo, pero la fila de `AdminImpersonation` es la fuente de verdad: un usuario autenticado no puede declarar a quién impersonar.
3. Banner fijo con nombre, correo, motivo, cuenta atrás y botón explícito para salir.
4. Caducidad de 30 minutos: al vencer, la sesión vuelve a la identidad del staff automáticamente. Las filas vencidas se cierran y auditan al entrar al backoffice.
5. Auditoría de inicio, fin y expiración con actor, objetivo, IP, motivo y duración (`IMPERSONATION_STARTED`, `IMPERSONATION_ENDED`, `IMPERSONATION_EXPIRED`).
6. Acciones destructivas del backoffice bloqueadas: `requireStaff` ignora las sesiones impersonadas y no se puede impersonar a otro staff, a la propia cuenta ni a cuentas suspendidas.
7. Pruebas: 5 unitarias nuevas (77 totales) y 1 E2E de impersonación (12 totales), con migración `20261215195722_admin_impersonation` aplicada en `crm_e2e`.

#### 6.4 — Antiabuso y runbooks

**Estado:** completada (15-dic-2026).

1. Bloqueo de dominios desechables en el registro con lista de proveedores y subdominios; se puede permitir un dominio concreto con `ALLOWED_EMAIL_DOMAINS`.
2. Límites de registro en tres capas: 3 intentos por minuto, 5 cuentas por hora por IP y 3 por 24 horas por dispositivo (cookie `crm_device`, best-effort).
3. Cuota de correo por cuenta: 50 envíos en 24 horas (`EMAIL_DAILY_QUOTA`), registrados en `email_sends`; al excederla la cuenta se suspende automáticamente y la decisión se audita como `EMAIL_QUOTA_EXCEEDED`.
4. Runbook de soporte en `docs/runbook-soporte.md`: severidades, criterios de suspensión, procedimientos, antiabuso, macros de respuesta, escalado y privacidad.
5. Pruebas: 7 unitarias nuevas (84 totales) y 1 E2E de registro con dominio desechable (13 totales), con migración `20261215200932_antiabuse_email_quota` aplicada en `crm_e2e`.

#### Criterios de aceptación

- Un usuario normal no puede ver ni ejecutar ninguna acción administrativa.
- Un caso típico de soporte se resuelve desde `/admin` sin SQL manual.
- Toda acción administrativa queda auditada.
- Un intento de abuso de registro o envío queda bloqueado y registrado.
- La impersonación es visible y revocable.
- Un usuario suspendido pierde el acceso de inmediato.

#### Riesgos

- Privacidad en impersonación. Mitigación: consentimiento, banner visible, auditoría y duración limitada.
- Escalada de privilegios. Mitigación: guardia en servidor, rol consultado en base de datos y pruebas de aislamiento.

---

### Fase 7 — Workspaces y equipos

**Duración:** 3,5 semanas, en cuatro subfases desplegables
**Valor:** agencias y equipos pueden colaborar; aumenta el ticket medio y la retención. Es la fase de mayor complejidad técnica y debe hacerse después de tener ingresos.

#### 7.1 — Esquema y backfill

**Estado:** completada (15-dic-2026).

Objetivo: dejar el modelo de datos listo para multi-tenant **sin cambiar el comportamiento actual**. La capa de datos sigue filtrando por `userId` hasta la 7.2, así que el despliegue de esta subfase no puede romper nada.

1. Modelos nuevos: `Workspace` (nombre, `slug` único), `Membership` (rol `OWNER`/`ADMIN`/`MEMBER` por usuario y workspace) e `Invitation` (token de un solo uso, caducidad y rol).
2. `workspaceId` nullable en todas las tablas de negocio (`clients`, `deals`, `quotes`, `products`, `invoices`, `interactions`, `reminders`, `document_sequences`) con relación e índice. `userId` se conserva como creador y auditoría.
3. Backfill: cada usuario existente recibe un workspace personal con membership `OWNER`; todas sus filas de negocio quedan asociadas a ese workspace. La migración `20261215211706_fase7_workspaces_schema` es idempotente y hay un script `pnpm workspace backfill|verify` para reejecutarla y auditar.
4. Los registros nuevos crean su workspace personal en la misma transacción que la cuenta, para que no queden usuarios huérfanos.
5. Seed y fixtures E2E crean también el workspace personal, de modo que el entorno de pruebas queda alineado con producción.
6. Pruebas: 20 unitarias nuevas (104 totales) y 1 E2E de registro con workspace (14 totales), con la migración aplicada en `crm_e2e`.
7. Verificación de migración sobre una copia de los datos reales en un esquema aislado: 4 usuarios (con acentos, sin nombre y preexistentes) y registros en las 8 tablas de negocio. Resultado: 0 registros huérfanos, 0 registros con workspace ajeno, 0 slugs duplicados y reaplicar el backfill no duplica nada.

**Decisiones de diseño**

- `workspaceId` es nullable en la 7.1 a propósito: permite desplegar el esquema por separado del cambio de lecturas y hace reversible el backfill.
- El slug se deriva del nombre normalizado más un sufijo estable del identificador del propietario (MD5 truncado a 8 caracteres), de modo que dos workspaces con el mismo nombre nunca colisionan. El runtime y el backfill en SQL usan el mismo algoritmo y generan exactamente el mismo slug.
- La idempotencia se apoya en la membership, no en el slug: un usuario con membership no vuelve a recibir workspace aunque se reejecute el backfill.
- `userId` no se elimina ni se duplica con datos de negocio: sigue siendo el autor de cada registro y permite auditar quién creó qué.
- La 7.1 no toca la capa de datos ni la UI: el workspace todavía no es visible para el usuario. Cambiarlo de alcance es trabajo de la 7.2.

#### 7.2 — Contexto y lecturas

**Estado:** completada (16-dic-2026).

Objetivo: que la aplicación lea y escriba **por workspace**, no por usuario, sin cambiar el comportamiento visible mientras el flag está apagado. Es la subfase de mayor riesgo del proyecto porque mueve la capa de datos completa: cualquier consulta que se olvide de filtrar es una fuga entre tenants.

1. **Contexto de tenant.** Se introduce `TenantScope` (`userId`, `workspaceId` y `mode`) resuelto desde la sesión en cada petición. El `workspaceId` se valida contra la tabla `memberships`, de modo que revocar una membership surte efecto de inmediato y un token manipulado no da acceso.
2. **Flag `WORKSPACES`.** Con `WORKSPACES=true` las lecturas filtran por `workspaceId`; apagado (por defecto) filtran por `userId`, que es el comportamiento actual. Las escrituras **siempre** guardan `workspaceId` y `userId`, para que los datos estén completos cuando se active el flag.
3. **Capa de datos.** Todas las funciones de `src/lib/data/*`, `dashboard-data`, `invoices/status` y la exportación de reportes reciben el `TenantScope` en lugar de un `userId`. Un único helper (`tenantFilter`) decide la columna de filtrado, así que no hay dos caminos que puedan divergir.
4. **Numeración y códigos por workspace.** `document_sequences` pasa a tener clave `(workspaceId, type, year)` y los números de cotización y factura y el código de producto pasan a ser únicos por workspace. La numeración es una garantía de integridad, no de visibilidad, así que **no** queda detrás del flag: hoy cada workspace tiene un único miembro y el resultado es idéntico al actual.
5. **Sesión y cambio de workspace.** El `workspaceId` activo viaja en el JWT y en la sesión. Un server action valida la membership, actualiza el token con `unstable_update` y refresca los datos; el selector del sidebar permite cambiarlo y queda bloqueado durante una impersonación.
6. **Impersonación.** Mientras dura una impersonación el workspace activo es el del usuario objetivo, nunca el del staff. El contexto lo resuelve por la membership del usuario efectivo.
7. **Pruebas y verificación.** 20 unitarias nuevas (124 totales) del filtro, del alcance, del contexto validado contra memberships, de la numeración y del código de producto por workspace; 2 E2E nuevos (16 totales) de aislamiento cruzado en lecturas, API y detalle, y de cambio de workspace desde el sidebar con persistencia tras recargar, con `WORKSPACES=true` en Playwright. Migración `20261216090000_fase7_workspace_context` aplicada en desarrollo y `crm_e2e`. Verificado 124/124 Vitest, 16/16 E2E, `tsc`, `lint` (1 warning preexistente), `build`, `prisma validate` y `git diff --check`.

**Decisiones de diseño**

- El flag solo afecta a las **lecturas**. Si afectara también a las escrituras, los datos creados con el flag apagado quedarían sin `workspaceId` y el día que se active habría que repetir el backfill.
- El `workspaceId` se valida contra la base de datos en cada petición, aunque viaje en el JWT. Es una consulta indexada y evita que una membership revocada siga dando acceso hasta que caduque el token.
- `workspaceId` sigue siendo **nullable** en las tablas de negocio: la migración es aditiva y no depende del orden entre `migrate deploy` y el reinicio de la aplicación. Las filas huérfanas se detectan con `pnpm workspace verify`.
- Al pasar a clave de workspace, `document_sequences` deja de tener la unicidad por usuario. Es necesario para que un usuario que pertenezca a varios workspaces (a partir de la 7.3) pueda numerar en cada uno.
- La migración fusiona las secuencias duplicadas por workspace conservando el valor mayor y aborta con un mensaje claro si encontrara números de documento repetidos dentro de un workspace, en lugar de reescribir numeración ya emitida.
- La 7.2 se despliega con `WORKSPACES` apagado, de modo que el cambio de lecturas a multicuenta es una variable de entorno reversible y no requiere otra migración.
- El workspace personal se crea en la transacción de registro y `ensurePersonalWorkspace` tolera carreras (P2002) releyendo la membership ya creada.

#### 7.3 Invitaciones y roles

**Estado:** completada (16-dic-2026).

Objetivo: que un workspace deje de ser personal y pueda compartirse con un equipo, con roles claros, invitaciones de un solo uso y trazabilidad de cada cambio. Se implementa en tres subfases atómicas.

1. **7.3.1 — Roles y auditoría.** Matriz de permisos `OWNER`/`ADMIN`/`MEMBER` en un módulo puro y guards de servidor que validan el rol contra `memberships` en cada petición (nunca contra el JWT). Se añade `WorkspaceAuditLog`, separado de `AdminAuditLog` (que es del backoffice de staff), con las acciones de invitación, cambio de rol, expulsión y transferencia. Invariantes: siempre existe al menos un `OWNER` y la propiedad solo cambia por transferencia explícita, nunca por un cambio de rol.
2. **7.3.2 — Invitaciones.** Crear invitación con email normalizado y validado, sin invitar a miembros existentes ni duplicar pendientes. El token es aleatorio, se guarda solo su hash SHA-256 y caduca a los 7 días; se envía por correo con la plantilla del CRM. Reenviar regenera el token y extiende la caducidad; revocar la deja inutilizable. La aceptación es atómica y de un solo uso: exige sesión con el mismo email, crea la membership de forma idempotente, marca la invitación como aceptada y cambia el workspace activo. Todo queda auditado y limitado por rate limit.
3. **7.3.3 — UI y cierre.** Página `/equipo` con miembros, roles, invitaciones pendientes, actividad reciente y acciones de invitar, reenviar, revocar, cambiar rol, expulsar y transferir la propiedad. La transferencia es transaccional: el nuevo `OWNER` pasa a serlo y el anterior queda como `ADMIN`. Enlace en el sidebar. E2E de invitar y aceptar un segundo usuario, workspace compartido con `WORKSPACES=true`, `MEMBER` sin permisos de gestión (403), revocación, cambio de rol auditado y transferencia.

**Decisiones de diseño**

- Los permisos se comprueban en servidor con el rol leído de `memberships`; el rol del JWT solo sirve para pintar la UI. Revocar o degradar a un miembro surte efecto en la siguiente petición.
- La matriz es pura (sin Prisma ni Next.js) para poder probarla: `OWNER` puede todo; `ADMIN` gestiona miembros e invitaciones de rango `MEMBER` y los datos del CRM, sin tocar al `OWNER` ni a otros `ADMIN`; `MEMBER` usa el CRM y ve el equipo, pero no lo gestiona.
- La propiedad no se invita ni se asigna con un selector de rol: solo se transfiere desde la UI del `OWNER`, en una transacción que deja exactamente un propietario.
- Las invitaciones no se aceptan automáticamente al abrir el enlace. El botón explícito evita que un escáner de correo consuma el token de un solo uso.
- El email de la invitación debe coincidir con el de la cuenta autenticada. Si el usuario no tiene sesión, el enlace viaja como `callbackUrl` por login y registro para no perderlo.
- El token en claro nunca se guarda ni se registra; solo viaja en el correo. La respuesta de la API incluye el enlace únicamente en modo E2E, donde el transporte de correo es mock y las pruebas necesitan completar el flujo.
- La auditoría de workspace es independiente de la de staff porque responde a otra pregunta: quién cambió los roles y la composición de un tenant, no qué hizo el soporte con una cuenta.

**Resultados y verificación**

- `src/lib/workspaces/permissions.ts` con la matriz y las reglas de gestión; `guards.ts` resuelve el actor y su rol desde `memberships`; `team.ts` entrega miembros, invitaciones y auditoría ya con los permisos calculados para que la UI solo pinte.
- Modelo `WorkspaceAuditLog` y migración `20261216120000_fase7_team_roles` (añade `workspace_audit_logs`, `invitations.acceptedByUserId` e `invitations.revokedAt`), aplicada en desarrollo y `crm_e2e`.
- API `/api/equipo/*`: crear, reenviar y revocar invitaciones; cambiar rol y expulsar miembros; transferir propiedad. Todas con same-origin, rate limit, validación Zod, permisos por rol y auditoría.
- Página pública `/invitaciones/[token]` con vista previa sin consumir el token, soporte de `callbackUrl` en login y registro, y aceptación mediante server action que cambia el workspace activo con `unstable_update`.
- Página `/equipo` con miembros, invitaciones, actividad y diálogos de confirmación; enlace "Equipo" en el sidebar.
- 39 pruebas unitarias nuevas (163 totales): matriz de permisos, reglas de invitación y expulsión, invariantes de propietario, tokens, estados, validación de invitaciones, aceptación y redirecciones seguras. 5 E2E nuevos (21 totales) de invitar/aceptar, workspace compartido con `WORKSPACES=true`, `MEMBER` sin permisos (403), revocación, cambio de rol auditado y transferencia con un único propietario.
- Verificado: 163/163 Vitest, 21/21 E2E en `crm_e2e`, `tsc --noEmit`, `lint` (1 warning preexistente en `client-form.tsx`), `build`, `prisma validate` y `git diff --check`.

#### 7.4 Billing por workspace (0,5 semana)

**Estado:** completada (23-dic-2026).

1. Mover la suscripción de `User` a `Workspace`.
2. Migrar suscripciones existentes conservando historial.
3. Precio por asiento para Agency.
4. Fallback temporal para cuentas sin workspace.

**Resultados y verificación**

- La `Subscription` ya vive en `Workspace` desde la Fase 3 (una por workspace, la cuota es compartida por el tenant). La 7.4 la consolida sin esquema de suscripción por usuario.
- Migración `20261223120000_fase7_billing_workspace`: crea `subscription_events` (historial inmutable de plan, estado, asientos, actor y metadatos), deja una fotografía `SUBSCRIPTION_MIGRATED` de cada suscripción existente y cubre con Pro grandfathered los workspaces que hubieran quedado sin suscripción. Aplicada en desarrollo y `crm_e2e`.
- `SubscriptionEvent` registra `TRIAL_STARTED`, `PLAN_ASSIGNED`, `SUBSCRIPTION_MIGRATED` y `SEATS_CHANGED`. La asignación manual (backoffice y `pnpm plan set`) escribe el cambio de suscripción y el evento en la misma transacción; `pnpm plan history <email>` y el detalle de admin muestran el historial.
- Precio por asiento en `src/lib/billing/plans.ts`: Agency cuesta $4.900 por asiento/mes, con mínimo de 1 asiento y máximo 5 miembros; `calculatePlanMonthlyPrice` calcula el total y el DTO de facturación expone asientos, unidad y precio mensual. La UI de `/precios`, el indicador del dashboard, el modal de upgrade y el backoffice muestran el desglose. Los cambios de asientos al aceptar invitaciones o expulsar miembros quedan en `subscription_events`.
- Fallback temporal para cuentas sin workspace: `resolveUserBillingContext` detecta la ausencia de membership y aprovisiona el workspace personal (con trial Pro de 14 días) antes de resolver el plan; `resolveTenantScope`, el detalle de admin y `pnpm plan set` reutilizan ese mismo camino. `pnpm workspace backfill` sigue disponible para reparaciones masivas.
- Pruebas: 7 unitarias nuevas (185 totales al cerrar 7.4) de precio por asiento, precio plano, fallback, registro de eventos y reconocimiento cliente del 402; E2E de `planes.spec.ts` ajustado al precio por asiento, al historial de suscripción y al aviso de exportación. Verificado al cerrar la subfase con 185/185 Vitest y 25/25 E2E en `crm_e2e`, `tsc --noEmit`, `lint`, `build`, `prisma validate` y `git diff --check`. Estado actual de la suite: 189/189 Vitest y 26/26 E2E.

#### Criterios de aceptación

- Dos workspaces no pueden verse ni modificarse entre sí, ni por API.
- Un miembro ve solo lo que su rol permite.
- La migración de datos y de suscripciones se prueba con un dump real.
- El cambio de workspace no pierde contexto ni duplica documentos.

#### Riesgos

- Fuga de datos entre tenants. Mitigación: flag, doble escritura, tests de aislamiento y revisión específica.
- Migración larga. Mitigación: subfases y ventana de mantenimiento si hace falta.

---

### Fase 8 — Retención y expansión

**Duración:** 2 semanas
**Valor:** reduce churn, recupera pagos fallidos y aumenta el ingreso por cuenta.

#### Alcance atómico

1. Dunning: reintentos, correos de pago fallido, gracia y downgrade.
2. Plan anual con descuento y cambio de ciclo.
3. Cupones, referidos y créditos.
4. Avisos de uso y sugerencias de upgrade según consumo.
5. Encuesta de cancelación y de NPS.
6. Campaña de win-back para cuentas canceladas.
7. Panel de churn, expansión y LTV.

#### Criterios de aceptación

- Un pago fallido se recupera o degrada sin intervención manual.
- Un usuario puede cambiar a plan anual.
- Se mide churn mensual, expansión y motivo de cancelación.
- Las campañas respetan bajas y consentimiento.

#### Riesgos

- Correos de dunning mal configurados. Mitigación: entorno de test y límites.

---

### Fase 9 — Cumplimiento, seguridad y escala

**Duración:** 2,5 semanas
**Valor:** confianza para vender a equipos y empresas, menor riesgo legal y operativo.

#### Alcance atómico

1. Exportación completa de datos por workspace y eliminación con confirmación.
2. Política de retención y borrado; registro de consentimiento.
3. 2FA para staff y opcional para usuarios.
4. CSP en `Report-Only` antes de endurecer; limpieza de deuda de R-25.
5. Rotación de secretos, escaneo de dependencias y revisión de permisos.
6. WAF/bot protection y rate limits por tenant.
7. Cola para correos/PDF si la latencia lo exige; almacenamiento de PDFs si crece el volumen.
8. Status page, runbooks de incidente y simulacro de recuperación.
9. Pentest externo y cierre de hallazgos críticos/altos.

#### Criterios de aceptación

- Un usuario puede exportar y eliminar su cuenta/workspace.
- 2FA está disponible y es obligatorio para staff.
- No quedan hallazgos críticos o altos abiertos del pentest.
- Un simulacro de caída y restauración se completa con RTO/RPO definidos.

#### Riesgos

- Alcance legal ambiguo. Mitigación: asesoría legal y priorizar exportar/eliminar/2FA.

---

## 7. Secuencia, dependencias y esfuerzo

| Fase | Depende de | Duración | Valor principal |
|---|---|---|---|
| 1. Fundaciones y deploy | — | 2 semanas | Producto online y respaldado |
| 2. Correo transaccional | 1 | 1 semana | Confiabilidad y escala |
| 3. Planes y cuotas | 1, 2 | 1,5 semanas | Empaquetado y control de costos |
| 4. Stripe + DTE | 3 | 2,5 semanas | Ingresos recurrentes |
| 5. Onboarding y activación | 2, 4 | 1,5 semanas | Conversión trial → pago |
| 6. Admin y antiabuso | 4 | 1,5 semanas | Operación y soporte |
| 7. Workspaces y equipos | 4, 6 | 3,5 semanas | Ticket medio y colaboración |
| 8. Retención y expansión | 4, 5 | 2 semanas | Menos churn, más ingreso |
| 9. Cumplimiento y escala | 7 | 2,5 semanas | Confianza y riesgo controlado |

**Total:** ~16–20 semanas a tiempo completo.

**Secuencia real (28-dic-2026):** las Fases 3, 6 y 7 se implementaron antes de las Fases 1, 2 y 4. La Fase 6 se adelantó porque el backoffice no necesita Stripe (véase la nota de secuencia) y la Fase 7.4 resolvió el billing por workspace con asignación manual de planes. La deuda pendiente sigue siendo la base operativa (Fase 1), el correo transaccional (Fase 2) y Stripe/DTE (Fase 4) para pasar de planes manuales a cobro recurrente.

### Hitos comerciales

- **Fin de la fase 2:** producto online con correo confiable; primeras demos.
- **Fin de la fase 3:** primeros clientes manuales con plan asignado.
- **Fin de la fase 4:** primer ingreso recurrente real.
- **Fin de la fase 5:** embudo medible y optimizable.
- **Fin de la fase 7:** apertura a agencias.
- **Fin de la fase 9:** preparado para clientes con requisitos de seguridad.

---

## 8. Métricas

### Métrica norte

**Cuentas activas semanales que emiten al menos una cotización o factura.**

### Embudo

1. Visita → registro.
2. Registro → email verificado.
3. Verificado → primer cliente.
4. Primer cliente → primer deal.
5. Primer deal → primera cotización.
6. Primera cotización → primer envío.
7. Primer envío → primera factura.
8. Trial → pago.

### Negocio

- MRR, ARPU y ARPA.
- Trial → pago (objetivo inicial 10–15%).
- Churn mensual (objetivo < 5%).
- Expansión y downgrade.
- CAC y LTV (cuando haya volumen).

### Producto y operación

- Activación a 7 días.
- Uso semanal por cuenta.
- Correos entregados, rebotes y quejas.
- Errores 5xx, p95 de latencia y uptime (objetivo 99,9%).
- Webhooks fallidos y reintentos.
- Tickets de soporte por cuenta.

---

## 9. Riesgos y decisiones abiertas

#### Riesgos principales

| Riesgo | Impacto | Mitigación |
|---|---|---|
| DTE/SII más complejo de lo previsto | Alto | Proveedor externo, fase 4b separada, proceso manual al inicio |
| Deliverabilidad de correo | Alto | Dominio propio, SPF/DKIM/DMARC, calentamiento y cuotas |
| Webhooks de Stripe duplicados o perdidos | Alto | Idempotencia, firma, reintentos y alertas |
| Migración a workspaces con fuga de datos | Muy alto | Flag, doble escritura, tests de aislamiento y revisión |
| Límites de plan mal calibrados | Medio | Grandfathering, avisos y revisión mensual |
| Carga de soporte | Medio | Backoffice, runbooks y base de conocimiento |
| Costos de infraestructura | Medio | Cuotas por plan, alertas de gasto y Neon autoscaling |

### Decisiones abiertas

1. ¿El ICP inicial son freelancers o agencias? Determina si la fase 7 se adelanta.
2. ¿Trial con tarjeta o sin tarjeta? Recomendación: sin tarjeta para maximizar activación.
3. ¿Proveedor de DTE?
4. ¿Descuento anual y porcentaje?
5. ¿Registro abierto o lista de espera durante la beta?
6. ¿Se mantiene Gmail SMTP como fallback de desarrollo? Resuelto en la Fase 2: sigue disponible solo como `EMAIL_TRANSPORT="smtp"` legado sin `EMAIL_FROM`; el modo por defecto de producción es Resend.
7. ¿Se ofrece SSO/SAML en algún plan? Recomendación: no antes de la fase 9.

---

## 10. Definition of Done por fase

> **Nota de estado (28-dic-2026):** las Fases 3, 6 y 7 completaron su alcance funcional y de pruebas, y la Fase 2 está implementada en código con `EMAIL_TRANSPORT` como selector de proveedor (no es un feature flag de despliegue). Los requisitos transversales de staging con copia de producción, observabilidad, `BILLING_ENFORCEMENT` y runbook de deploy/rollback dependen de la Fase 1 y siguen pendientes. El único feature flag implementado es `WORKSPACES`; `EMAIL_TRANSPORT` permite volver a `smtp` o `mock` (solo E2E) sin cambiar código.

Una fase no se cierra hasta que cumple:

- [ ] `pnpm exec tsc --noEmit` sin errores.
- [ ] `pnpm run lint` sin errores nuevos.
- [ ] `pnpm test` en verde con pruebas nuevas de la lógica añadida.
- [ ] `pnpm run test:e2e` en verde con el flujo crítico nuevo.
- [ ] `pnpm run build` correcto.
- [ ] Migración probada en staging con copia de producción.
- [ ] Feature flag documentado y apagable.
- [ ] Observabilidad: logs, métricas y alerta para el flujo nuevo.
- [ ] Seguridad: autenticación, propiedad, validación Zod, rate limit y límite de payload.
- [ ] Documentación actualizada: `PRD.md`, `README.md`, `SAAS_ROADMAP.md`.
- [ ] Runbook y rollback escritos.
- [ ] Criterios de aceptación de la fase verificados.

---

## 11. Qué no hacer todavía

- Microservicios, Kubernetes o colas propias antes de necesitarlas.
- Multi-moneda, multi-idioma o multi-región.
- App móvil nativa.
- Funciones de IA generativa.
- RBAC empresarial y SSO antes de tener equipos y clientes.
- Reescritura del frontend o del modelo de datos.
- Personalización por cliente (logos, dominios) antes de la fase 7.

---

## 12. Primeros 10 días (sprint 0)

1. Validar ICP y precios con 5–10 freelancers/agencias.
2. Crear cuenta de Stripe, Resend, Vercel y Sentry.
3. Crear bases Neon de staging y producción.
4. Desplegar `develop` en staging y probar el flujo completo.
5. Configurar dominio, HTTPS y variables de entorno.
6. Añadir Sentry y uptime monitor.
7. Redactar términos, privacidad y política de cancelación.
8. Verificar dominio en Resend (SPF/DKIM/DMARC).
9. Documentar el runbook de deploy y rollback.
10. Revisar este roadmap y cerrar las decisiones abiertas de la sección 9.

---

## 13. Relación con los hallazgos de `REVISION.md`

- **R-15** (`withAuth`/`apiError`): conviene cerrarlo en la fase 1 o 6 para reducir boilerplate antes de sumar endpoints de billing/admin.
- **R-25** (CSP duplicada, HSTS en dev): fase 1.
- **R-39** (`@types/node`): fase 1.
- **R-42** (`popover` sin uso): limpieza en fase 1.
- **R-08** (redondeo monetario): ya mitigado con CLP entero; revisar `decimal.js` si aparecen importes grandes.
- **R-44** (`AGENTS.md`/`agentRules`): decidir en fase 1.

---

> Este documento es una propuesta. El orden puede ajustarse según aprendizaje comercial. Para monetizar, el orden recomendado sigue siendo Fase 1 → Fase 2 → Fase 4; las Fases 6 y 7 pueden adelantarse como ocurrió porque operan con asignación manual de planes, pero la integración de Stripe (Fase 4) sigue pendiente para cerrar el cobro recurrente.