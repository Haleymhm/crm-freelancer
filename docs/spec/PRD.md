# Product Requirements Document (PRD) — CRM Freelancer

> **Última actualización:** 28 de diciembre de 2026.
> Este documento describe el producto tal como está implementado en `develop`; están completados el catálogo de productos y servicios (numeración histórica “Fase 4”, distinta de la Fase 4 actual del roadmap: Stripe + DTE), la Fase 2 (correo transaccional confiable, implementada en código con verificación de entrega real pendiente de dominio/Resend en producción) y su extensión de correo propio por workspace (7.5), las fases 3 (planes, cuotas y entitlements), 6 (administración y antiabuso), 7 (workspaces y equipos, incluido 7.4 billing por workspace) y los E2E con Playwright (R-37). Para el historial de hallazgos y el roadmap, ver [`REVISION.md`](REVISION.md) y [`SAAS_ROADMAP.md`](SAAS_ROADMAP.md).

## 1. Resumen

CRM minimalista en español para freelancers, agencias pequeñas y negocios de servicios. Cubre el ciclo desde el primer contacto hasta la cotización, el envío por correo, la facturación y el seguimiento, sin la complejidad de un CRM corporativo.

## 2. Stack técnico

- **Frontend:** React 19, Next.js 16 (App Router, Server Components), Tailwind CSS y Radix UI.
- **Backend:** Route Handlers de Next.js con validación Zod.
- **Base de datos:** PostgreSQL con Prisma ORM y migraciones versionadas.
- **Autenticación:** Auth.js v5 (beta) con estrategia JWT y credenciales (bcrypt).
- **UI:** dnd-kit para el Kanban, React Hook Form + Zod para formularios, Recharts para reportes.
- **Documentos:** PDF generado en servidor con `@react-pdf/renderer`.
- **Correo:** transporte abstraído en `src/lib/email/` con `resend` (API REST, recomendado en producción), `smtp` (Nodemailer, con compatibilidad legada Gmail) y `mock` (desarrollo/E2E), seleccionado por `EMAIL_TRANSPORT`; remitente del dominio del producto vía `EMAIL_FROM` y webhook de Resend firmado con Svix. Cada workspace puede configurar su propio proveedor (Resend, Gmail SMTP o SMTP genérico) con credenciales cifradas AES-256-GCM mediante `EMAIL_CONFIG_ENCRYPTION_KEY` y fallback a la configuración de plataforma.
- **Planes y cuotas:** catálogo `FREE`/`PRO`/`AGENCY` en `src/lib/billing/plans.ts`, reglas puras en `entitlements.ts`, suscripción por workspace e historial en `subscription_events` (sin Stripe hasta la Fase 4 del roadmap: Stripe + DTE).
- **Moneda:** peso chileno (CLP) sin decimales, con formato `es-CL` y redondeo a pesos enteros en cliente y servidor.
- **Pruebas:** Vitest 5 para lógica unitaria e integración, y Playwright 1.66 (Chromium) para E2E contra la aplicación real.

## 3. Modelo de datos

Las entidades de negocio pertenecen a un `Workspace` (tenant activo) y conservan `userId` como autor del registro. Las lecturas filtran por `workspaceId` con `WORKSPACES=true`; con el flag apagado filtran por `userId`.

- **User:** cuenta del freelancer. Incluye `emailVerified`, `tokenVersion` (revocación de sesiones) y estado de suspensión.
- **Workspace / Membership / Invitation:** workspace con `name` y `slug` único; membership con rol `OWNER`, `ADMIN` o `MEMBER`; invitación con hash SHA-256 del token, caducidad de 7 días y trazabilidad de aceptación/revocación.
- **Subscription / SubscriptionEvent:** una suscripción por workspace (plan, estado `ACTIVE`/`TRIALING`/`PAST_DUE`/`CANCELED`, trial y periodo) e historial inmutable de plan, estado y asientos con actor y metadatos.
- **UsageEvent / EmailSend / WorkspaceEmailConfig / WorkspaceAuditLog / AdminAuditLog:** consumo mensual de exportaciones, envíos de correo por workspace (solo los tipos facturables cuentan para cuota) y auditoría de composición del workspace y del backoffice de staff. `EmailSend` registra proveedor, `providerMessageId` único, asunto, estado de entrega (`PENDING`, `SENT`, `DELIVERED`, `DELAYED`, `BOUNCED`, `COMPLAINED`, `FAILED`), último evento, marcas de entrega/rebote/queja, origen (`configSource` `PLATFORM`/`WORKSPACE`), `emailConfigId` y `fromEmail`. `WorkspaceEmailConfig` guarda como máximo una configuración de correo propia por workspace: proveedor (`RESEND`, `GMAIL_SMTP`, `SMTP`), remitente, `replyTo`, estado de verificación/último error y secretos cifrados (`resendApiKeyEncrypted`, `resendWebhookSecretEncrypted`, `smtpPasswordEncrypted`), nunca en claro.
- **Client:** cliente unificado para **personas y empresas** (`type`, `name`, `taxId`, email, teléfono, contacto, web, dirección y notas). No existen entidades separadas de “Company” y “Contact”.
- **Deal:** oportunidad del pipeline con valor, etapa, cliente opcional, descripción y fecha estimada de cierre.
- **Quote:** cotización asociada a un deal, con ítems JSON, subtotal, impuesto, `taxRate`, total, estado y fecha de envío.
- **Invoice:** factura asociada a un deal y opcionalmente a una cotización, con vencimiento, estado, `taxRate` y fecha de envío.
- **Interaction:** historial de contacto (`EMAIL`, `LLAMADA`, `REUNION`, `NOTA`, `WHATSAPP`) ligado a cliente y/o deal.
- **Reminder:** recordatorio de seguimiento ligado a un deal.
- **DocumentSequence:** secuencia atómica por workspace, tipo y año para numerar cotizaciones y facturas sin colisiones.
- **Product (catálogo de productos, completado):** catálogo de productos y servicios **sin control de stock**. Guarda `code` (único por workspace), `name`, `description`, `unitPrice` (neto) y `taxRate` de referencia. Los ítems de cotización guardan un snapshot con `productId` opcional, por lo que cambiar o archivar un producto no altera documentos ya emitidos.
- **VerificationToken:** token de un solo uso (hash SHA-256) para verificar email o restablecer contraseña.

## 4. Funcionalidades

### 4.1 Autenticación y cuentas

- Registro con email y contraseña (mínimo 12 caracteres) y respuesta anti-enumeración.
- Verificación de email obligatoria en producción por defecto (desactivable solo con `REQUIRE_EMAIL_VERIFICATION=false`; en desarrollo se activa con `true`); el correo se envía al registrarse, se puede reenviar desde login/`/reenviar-verificacion` con rate limit y respuesta anti-enumeración, y al verificar se envía una bienvenida best-effort.
- Recuperación de contraseña con token de un solo uso y caducidad.
- Revocación de sesiones JWT al cambiar la contraseña mediante `tokenVersion`.
- Rate limiting por IP/usuario, bloqueo progresivo y fallback en memoria o Redis/Upstash.

### 4.2 Dashboard y reportes

- Métricas de deals activos, ingresos, cotizaciones pendientes, clientes y actividades recientes.
- Reportes de ingresos, conversión y distribución por etapa con filtros de fecha.
- Exportación CSV de deals y facturas con protección contra fórmulas.

### 4.3 Clientes

- CRUD unificado de personas y empresas, búsqueda y filtro por tipo.
- Vista 360° por cliente con oportunidades, interacciones, cotizaciones y facturas.
- Acción rápida para enviar un correo al cliente.

### 4.4 Pipeline

- Kanban con las etapas `PROSPECTO`, `CONTACTADO`, `PROPUESTA_ENVIADA`, `NEGOCIACION`, `CERRADO_GANADO` y `CERRADO_PERDIDO`.
- Drag-and-drop con dnd-kit (ratón, táctil y teclado) y actualización optimista con rollback.
- Vista de detalle del deal con información, interacciones, recordatorios, cotizaciones y facturas.
- Advertencia al borrar deals con documentos asociados.

### 4.5 Cotizaciones y facturas

- Ítems con cantidad, precio unitario y total; cálculo de impuestos en servidor con `taxRate` persistido.
- Numeración atómica por workspace y año (`COT-YYYY-NNN`, `FAC-YYYY-NNN`), sin límite de 999.
- Máquina de estados de cotización y sincronización controlada de la etapa del deal.
- Facturas que pueden crearse desde un deal o una cotización, con vencimiento y estados `PENDIENTE`, `PAGADA`, `VENCIDA` y `CANCELADA`.
- Marcado automático de facturas vencidas al listar o leer.
- Descarga de PDF generado en servidor y envío por correo con el PDF adjunto.

### 4.6 Interacciones y recordatorios

- Registro de interacciones y recordatorios desde el detalle del deal.
- Visualización en dashboard y en la vista 360° del cliente.

### 4.7 Correos

- Página `/correos` con compositor, historial de envíos y avisos de configuración del transporte.
- Envío manual y envío de cotizaciones/facturas; cada envío queda registrado como interacción `EMAIL` y trazado en `email_sends`.
- Remitente del dominio del producto (`EMAIL_FROM`) y `replyTo` con el email del usuario autenticado.
- Con dominio propio/Resend puede enviar cualquier usuario autenticado salvo que `EMAIL_ALLOWED_USERS` defina una allowlist; el SMTP legado de Gmail sin `EMAIL_FROM` sigue restringido a `GMAIL_USER` y `mock` siempre permite.
- Plantillas completas: verificación, reset, bienvenida, invitación, cotización, factura, manual y prueba.
- Correo propio por workspace: `OWNER` y `ADMIN` gestionan `/ajustes/correo` y `GET/PUT/DELETE /api/ajustes/correo` + `POST /api/ajustes/correo/test`; `MEMBER` recibe `403` y una sesión impersonada no puede modificar ni probar. Los correos de negocio (`quote`, `invoice`, `manual`, `test`, `invitation`) usan la configuración activa del workspace o la de plataforma si no existe, sin fallback silencioso si falla; los de autenticación (`auth_verification`, `auth_password_reset`, `auth_welcome`) siempre usan la plataforma. La configuración SMTP valida hosts públicos, IPs no privadas/reservadas, puertos permitidos y TLS en cada conexión (SSRF). Los cambios, pruebas y bajas quedan auditados sin secretos.
- `POST /api/webhooks/resend` (plataforma) y `POST /api/webhooks/resend/[configId]` (Resend propio) verifican la firma Svix y actualizan de forma idempotente entregas, rebotes, quejas y fallos sin romper el flujo si el envío es desconocido o el evento se repite; el webhook por configuración solo afecta envíos de su workspace/configuración.

### 4.8 Productos — catálogo sin stock (completado)

- CRUD de productos por workspace con **código, nombre, descripción, precio unitario neto e IVA de referencia (19% en Chile)**. No hay stock, almacenes, movimientos ni unidades de medida.
- El código es **obligatorio y único por workspace**; el formulario sugiere uno automático (`PROD-001`, `PROD-002`…) si se deja vacío y la base de datos garantiza la unicidad.
- El precio se puede introducir **neto o con IVA**; el otro se calcula con la tasa del producto y solo se persiste el neto para evitar inconsistencias.
- **Archivar en lugar de borrar:** los productos archivados desaparecen de los selectores pero se conservan para el historial. Se pueden reactivar.
- **Integración con cotizaciones:** selector de producto por línea y botón "Agregar desde catálogo" con multi-selección. Al elegir un producto se copian nombre y precio neto (editables) y se guarda `productId` como referencia.
- **IVA global:** la cotización mantiene un único `taxRate`, con 19% por defecto (IVA chileno). El IVA del producto solo lo sugiere al añadir la primera línea; si se mezclan productos con tasas distintas, se aplica el IVA global y la UI muestra un aviso.
- Los PDFs, correos y la facturación desde cotización no cambian: heredan los ítems y el IVA global.

**Fuera de alcance del catálogo de productos:** stock, almacenes, categorías, unidades de medida, imágenes, importación CSV, historial de precios y monedas múltiples.

### 4.9 Equipo, roles e invitaciones — Fase 7.3, completada

- **Roles del workspace:** `OWNER`, `ADMIN` y `MEMBER`. La matriz de permisos es única y se aplica en servidor con el rol leído de `memberships` en cada petición.
  - `OWNER`: todos los permisos, incluida la transferencia de propiedad.
  - `ADMIN`: gestiona miembros e invitaciones de rango `MEMBER` y los datos del CRM; no toca al `OWNER` ni a otros `ADMIN`.
  - `MEMBER`: usa el CRM y ve el equipo, sin invitaciones ni gestión de roles.
- **Invitaciones por email:** token aleatorio de un solo uso, guardado solo como hash SHA-256, con caducidad de 7 días. No se invita a miembros existentes ni se duplica una pendiente. Reenviar regenera el token y extiende la caducidad; revocar invalida el enlace.
- **Aceptación:** atómica y de un solo uso; exige sesión con el correo invitado, crea la membership de forma idempotente y deja activo el workspace compartido. El enlace sobrevive al login o registro mediante `callbackUrl`.
- **Transferencia de propiedad:** solo el `OWNER`; transacción serializable que deja al nuevo `OWNER` y al anterior como `ADMIN`, garantizando siempre exactamente un propietario.
- **Auditoría:** `workspace_audit_logs` registra invitaciones, cambios de rol, expulsiones y transferencias con actor, objetivo, IP, fecha y metadatos. Es independiente de la auditoría de staff.
- **UI (`/equipo`):** miembros, roles, invitaciones pendientes, actividad reciente y acciones de invitar, reenviar, revocar, cambiar rol, expulsar y transferir propiedad.
- **Colaboración:** requiere `WORKSPACES=true` para que las lecturas se compartan por workspace; apagado, cada usuario sigue viendo solo sus propios registros.

### 4.10 Planes, cuotas y billing por workspace — Fases 3 y 7.4, completadas

- **Planes:** `FREE` ($0), `PRO` ($9.900/mes plano) y `AGENCY` ($4.900/asiento/mes, mínimo 1 y máximo 5 asientos; tope $24.500/mes). Precios en CLP + IVA 19%.
- **Límites:** Free 1 miembro, 5 clientes, 3 cotizaciones/mes, 1 factura/mes, 5 productos, 20 correos/mes y 3 exportaciones/mes; Pro 1 miembro, clientes/productos ilimitados, 100 cotizaciones/mes, 50 facturas/mes, 500 correos/mes y 100 exportaciones/mes; Agency hasta 5 miembros, clientes/productos/documentos/exportaciones ilimitados y 2.000 correos/mes.
- **Trial y grandfathering:** workspace nuevo en `PRO` `TRIALING` por 14 días; al vencer cae a `FREE` sin borrar datos. Workspaces previos a la migración quedan `PRO` grandfathered.
- **Cuotas por workspace:** conteo mensual calendario UTC por `workspaceId` (compartido por el equipo). La cuota diaria antiabuso de 50 correos/24 h permanece como techo independiente.
- **Enforcement:** los límites bloquean escrituras nuevas (clientes, cotizaciones, facturas, productos, correos, exportaciones y miembros al invitar/aceptar) y nunca lecturas ni borrados. La API responde `402` con `code: "LIMIT_REACHED"`, `resource`, `plan`, `limit`, `used` y `cta` a `/precios`; formularios y exportaciones muestran un aviso con CTA.
- **Precio por asiento e historial:** aceptar invitaciones o expulsar miembros registra `SEATS_CHANGED` en `subscription_events`; el alta, cambio de plan y migración también quedan auditados. La UI de `/precios`, el dashboard, el modal de upgrade y el backoffice muestran asientos y precio mensual.
- **Asignación manual:** staff cambia el plan con `CAMBIAR_PLAN` en `/admin/usuarios/[id]` (auditado en `admin_audit_logs` y `subscription_events`) o con `pnpm plan list|show|set|history <email>`.
- **Fallback sin workspace:** una cuenta sin membership obtiene su workspace personal con trial Pro al resolver billing; `pnpm workspace backfill` repara lotes.

## 5. Seguridad y calidad

- Aislamiento por workspace activo (o por `userId` con `WORKSPACES` apagado) y validación de propiedad de relaciones (clientes, deals, cotizaciones): las lecturas usan `TenantScope` y las escrituras guardan `workspaceId` y `userId`, con la membership validada contra la base en cada petición.
- Validación Zod y límite de payload (1 MB) en las mutaciones.
- Protección CSRF por origen, CSP con nonce por petición y cabeceras de seguridad.
- Cookies `HttpOnly`, `SameSite=Lax` y `Secure`/prefijo `__Host-` en producción.
- `Cache-Control: no-store` en respuestas autenticadas.
- Pruebas unitarias con Vitest (294 pruebas) y E2E con Playwright (32 pruebas) en CI, además de `tsc`, ESLint y auditoría de dependencias.
- La suite E2E usa una base de datos aislada (`E2E_DATABASE_URL` obligatoria), transporte simulado solo con `E2E=true` + `EMAIL_TRANSPORT=mock`, guarda captura/vídeo/trace en fallo y corre en un job de CI separado con PostgreSQL 16. Incluye login sin verificar y reenvío, límites 402 en API, aviso de exportación en UI y asignación manual de plan con historial.
- Healthcheck `/api/health` y logs estructurados en JSON.

## 6. Limitaciones y siguientes pasos

- El tenant de datos es el workspace activo, con roles `OWNER`, `ADMIN` y `MEMBER` en `memberships`, matriz de permisos, invitaciones y auditoría de equipo desde la Fase 7.3. La colaboración real entre miembros necesita `WORKSPACES=true`; con el flag apagado las lecturas siguen separadas por `userId`. Existe además un rol global `STAFF` para el backoffice de administración: su menú muestra solo `/admin`, las rutas del CRM lo redirigen a `/admin` y las APIs del CRM responden `403` salvo durante una impersonación, que opera como el usuario objetivo.
- El rate limiting distribuido requiere configurar Redis/Upstash; sin ello usa memoria del proceso.
- Los ítems de cotización/factura se guardan como JSON (con `productId` opcional desde la incorporación del catálogo de productos), lo que limita los reportes agregados por producto; normalizar las líneas queda como mejora futura.
- No hay adjuntos de archivos en deals/clientes ni integración con pasarelas de pago: la asignación de planes es manual (backoffice/CLI) hasta la Fase 4 del roadmap (Stripe y DTE).
- La Fase 2 y el correo propio por workspace quedaron implementados en código; para aceptación final en producción falta configurar el dominio verificado en Resend de plataforma (SPF, DKIM, DMARC), su webhook, `EMAIL_CONFIG_ENCRYPTION_KEY` y validar la entrega real a Gmail, Outlook y dominios corporativos, además del flujo SMTP/Resend de un workspace con credenciales reales. El SMTP legado de Gmail queda solo como fallback explícito.
- Roadmap de conversión a SaaS por fases: [`SAAS_ROADMAP.md`](SAAS_ROADMAP.md).
