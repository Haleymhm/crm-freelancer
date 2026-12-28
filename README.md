# CRM Freelancer

Un CRM minimalista en español diseñado para freelancers, agencias pequeñas y negocios de servicios. Cubre el ciclo completo desde el primer contacto con el cliente hasta la cotización y facturación, sin la complejidad de sistemas corporativos pesados.

> **Roadmap SaaS:** [`SAAS_ROADMAP.md`](SAAS_ROADMAP.md) — conversión a SaaS por fases (despliegue, correo, planes, cobro, onboarding, equipos y cumplimiento).

## 🚀 Características Principales

- **Dashboard Integrado:** Visualización de deals activos, ingresos del mes, cotizaciones pendientes, clientes nuevos, actividades recientes y recordatorios.
- **Gestión Unificada de Clientes (`/clientes`):** Registro único para **Personas** y **Empresas** (RUT/RUN/DNI, email, teléfono, persona de contacto en empresas, sitio web, dirección y notas), con filtro por tipo y búsqueda.
- **Pipeline de Ventas Kanban (`/pipeline`):** Tablero visual interactivo con etapas (`PROSPECTO`, `CONTACTADO`, `PROPUESTA_ENVIADA`, `NEGOCIACION`, `CERRADO_GANADO`, `CERRADO_PERDIDO`).
- **Cotizaciones y Propuestas (`/cotizaciones`):** Creación con líneas de servicio, cálculo de impuestos en servidor, máquina de estados (`BORRADOR` → `ENVIADA` / `RECHAZADA` → `ACEPTADA`), sincronización automática con el Deal y exportación a PDF.
- **Facturación (`/facturas`):** Generación de facturas desde deals o cotizaciones, control de estados (`PENDIENTE`, `PAGADA`, `VENCIDA`, `CANCELADA`), marcado automático de vencidas y PDF descargable.
- **Catálogo de Productos (`/productos`) — Fase 4 completada:** productos y servicios **sin control de stock**, con código único por workspace, nombre, descripción, precio neto e IVA de referencia (19% en Chile). Permite archivar/reactivar y elegir productos (uno o varios) al crear cotizaciones, manteniendo un IVA global en la cotización.
- **Correos (`/correos`) — Fase 2 implementada:** envío de cotizaciones y facturas en PDF con transporte abstraído (`resend`, `smtp` o `mock`), dominio propio vía `EMAIL_FROM` y `replyTo` del usuario, compositor de correos manuales, registro de cada envío como interacción `EMAIL` y estado de entrega (rebotes y quejas por webhook).
- **Correo propio por workspace (`/ajustes/correo`) — completado:** `OWNER` y `ADMIN` configuran Resend, Gmail por SMTP o SMTP genérico para su workspace, con secretos cifrados AES-256-GCM y fallback a la configuración de plataforma; los correos de autenticación siempre salen con la plataforma.
- **Interacciones y Recordatorios:** Registro de interacciones (`EMAIL`, `LLAMADA`, `REUNION`, `NOTA`, `WHATSAPP`) y recordatorios de seguimiento asociados a deals.
- **Reportes (`/reportes`):** Gráficos de ingresos mensuales, tasa de conversión y distribución de deals por etapa, con filtros de fecha y exportación CSV de deals y facturas.
- **Equipo, roles e invitaciones (`/equipo`) — Fase 7.3 completada:** miembros del workspace con roles `OWNER`, `ADMIN` y `MEMBER`, invitación por correo con token de un solo uso y caducidad de 7 días, reenvío/revocación, cambio de rol, expulsión, transferencia de propiedad y auditoría de la actividad del equipo.
- **Planes, cuotas y billing por workspace (`/precios`) — Fases 3 y 7.4 completadas:** planes `FREE`, `PRO` y `AGENCY` con trial de 14 días, límites en servidor por recurso, página de precios, indicador de uso en el dashboard con avisos al 80% y 100%, modal de upgrade, cobro por asiento de Agency, historial de suscripción y asignación manual desde el backoffice o por CLI.
- **Cuentas:** Registro con verificación de email obligatoria en producción por defecto, reenvío de verificación con rate limit, correo de bienvenida, recuperación de contraseña con token de un solo uso y revocación de sesiones JWT al cambiar la contraseña.

## 🛠️ Stack Tecnológico

- **Framework:** [Next.js 16.4.6](https://nextjs.org/) (App Router, Turbopack, `src/proxy.ts`)
- **UI & Librerías:** React 19, [Tailwind CSS](https://tailwindcss.com/), [Shadcn UI](https://ui.shadcn.com/), [Recharts](https://recharts.org/), [@react-pdf/renderer](https://react-pdf.org/), [dnd-kit](https://dndkit.com/)
- **Pruebas E2E:** [Playwright](https://playwright.dev/) 1.66 sobre Chromium
- **Lenguaje:** [TypeScript](https://www.typescriptlang.org/) (Strict Mode)
- **Formularios y Validación:** [React Hook Form](https://react-hook-form.com/) + [Zod](https://zod.dev/)
- **Base de Datos y ORM:** PostgreSQL + [Prisma 6](https://www.prisma.io/)
- **Moneda:** peso chileno (CLP), sin decimales; formato único `es-CL` en UI, PDFs, correos y CSV.
- **Autenticación:** [Auth.js](https://authjs.dev/) (`next-auth@5.0.0-beta.32`, estrategia JWT)
- **Gestor de Paquetes:** [pnpm](https://pnpm.io/)

## 🔌 API Routes

Todas las rutas privadas resuelven el alcance de tenant desde la sesión (`TenantScope`) y validan pertenencia de recursos por `workspaceId` o por `userId` según el flag `WORKSPACES`, esquemas Zod con `safeParse`, protección CSRF (`Origin` / `Sec-Fetch-Site`), límites de tamaño de payload (1 MB) y cabeceras `Cache-Control: no-store`:

- `POST /api/registro` — Registro de usuarios (contraseña >= 12 caracteres, rate limiting, respuesta anti-enumeración).
- `GET/POST /api/auth/[...nextauth]` — Autenticación con rate limiting y bloqueo progresivo tras intentos fallidos.
- `GET/POST /api/clientes`, `GET/PUT/DELETE /api/clientes/[id]` — Gestión unificada de clientes.
- `GET/POST /api/deals`, `PATCH/DELETE /api/deals/[id]` — Gestión de oportunidades y etapas.
- `GET/POST /api/cotizaciones`, `GET/PUT/PATCH/DELETE /api/cotizaciones/[id]` — Cotizaciones y transiciones de estado.
- `GET/POST /api/facturas`, `GET/PATCH/DELETE /api/facturas/[id]` — Facturas y transiciones de estado.
- `GET/POST /api/productos`, `GET/PUT/DELETE /api/productos/[id]`, `GET /api/productos/siguiente-codigo` — Catálogo de productos sin stock (Fase 4); `DELETE` archiva y `PUT` permite reactivar.
- `GET/POST /api/interacciones`, `DELETE /api/interacciones/[id]` — Historial de interacciones.
- `GET/POST /api/recordatorios`, `PATCH/DELETE /api/recordatorios/[id]` — Recordatorios de seguimiento.
- `GET /api/reportes/revenue`, `/api/reportes/conversion`, `/api/reportes/stages` — Métricas de reportes (aceptan `from` y `to` en formato `YYYY-MM-DD`).
- `GET /api/reportes/export?type=deals|invoices` — Exportación CSV con el mismo rango de fechas.
- `POST /api/auth/solicitar-reset`, `POST /api/auth/restablecer` — Recuperación de contraseña con token de un solo uso.
- `POST /api/auth/verificar-email` — Verificación de correo con token de un solo uso y envío de bienvenida.
- `POST /api/auth/reenviar-verificacion` — Reenvío de verificación para cuentas pendientes con rate limit por IP y por correo y respuesta anti-enumeración.
- `POST /api/email/test`, `POST /api/email/enviar` — Prueba del transporte activo y envío manual.
- `GET/PUT/DELETE /api/ajustes/correo`, `POST /api/ajustes/correo/test` — Configuración de correo propia del workspace (Resend, Gmail SMTP o SMTP genérico) para `OWNER`/`ADMIN`, con secretos cifrados y prueba de conexión.
- `POST /api/webhooks/resend`, `POST /api/webhooks/resend/[configId]` — Webhooks firmados (Svix) de plataforma y por configuración Resend propia; actualizan entregas, rebotes, quejas y fallos en `email_sends` con aislamiento por tenant.
- `POST /api/cotizaciones/[id]/enviar`, `POST /api/facturas/[id]/enviar` — Envío por correo con PDF adjunto.
- `POST /api/equipo/invitaciones`, `POST /api/equipo/invitaciones/[id]` (`REENVIAR`/`REVOCAR`), `PATCH/DELETE /api/equipo/miembros/[id]`, `POST /api/equipo/transferir` — Gestión de equipo e invitaciones con permisos por rol.
- `POST /api/admin/usuarios/[id]/acciones` — Acciones de soporte auditadas: suspender/reactivar, revocar sesiones, reenviar verificación, enlace de restablecimiento, nota interna e impersonación, además de `CAMBIAR_PLAN` para asignar el plan del workspace.
- `402 LIMIT_REACHED` — Cualquier mutación o exportación que agote su cuota devuelve el payload uniforme `code`, `resource`, `plan`, `limit`, `used` y `cta` (`/precios`).
- `GET /api/cotizaciones/[id]/pdf`, `GET /api/facturas/[id]/pdf` — Descarga del PDF generado en servidor.
- `GET /api/health` — Healthcheck público: comprueba la base de datos y devuelve `200` o `503` con latencia y uptime.

## 🔒 Seguridad y Hardening

- **Cabeceras y CSP:** Configuradas en `next.config.js` (`X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, `COOP`, `CORP`, HSTS, `poweredByHeader: false`) y CSP estricta con `nonce` por petición en `src/proxy.ts`.
- **Sesión y Cookies:** Cookies `HttpOnly`, `SameSite=Lax`, `Secure` en producción (prefijo `__Host-`), `maxAge` de 8 horas y validación obligatoria de `AUTH_SECRET` (>= 32 caracteres) en producción.
- **Aislamiento servidor-cliente:** Uso de `server-only` en la capa de acceso a datos (`prisma`, `auth`, `dashboard-data`, `rate-limit`, `email`, helpers HTTP).
- **Correo y tokens:** credenciales de Resend/SMTP solo en servidor; las credenciales propias del workspace se guardan cifradas con AES-256-GCM (`EMAIL_CONFIG_ENCRYPTION_KEY`) y nunca se exponen en API, UI, logs ni auditoría. Con dominio propio/Resend puede enviar cualquier usuario autenticado (salvo `EMAIL_ALLOWED_USERS`), mientras que el SMTP legado de Gmail sin `EMAIL_FROM` sigue restringido a `GMAIL_USER` y `mock` solo está permitido en desarrollo/test o E2E. El SMTP de workspace valida DNS público, IPs privadas/reservadas, puertos permitidos y TLS en cada conexión. Webhooks de Resend con firma Svix y tolerancia de tiempo. Tokens de verificación y reset guardados como hash SHA-256 con caducidad y un solo uso.
- **Rate limiting:** ventana deslizante por IP/usuario y bloqueo progresivo en login. Usa Redis/Upstash si se definen `UPSTASH_REDIS_REST_URL`/`UPSTASH_REDIS_REST_TOKEN` (recomendado en producción multi-instancia) y cae a memoria del proceso si no está configurado o Redis falla.
- **CI y Dependencias:** Flujo en [`.github/workflows/ci.yml`](.github/workflows/ci.yml) (`tsc`, `lint`, Vitest, `pnpm audit --prod`, verificación de cabeceras y un job E2E separado con PostgreSQL + Playwright) y [`.github/dependabot.yml`](.github/dependabot.yml).

## 🛡️ Administración (staff)

El backoffice vive en `/admin` y requiere el rol global `STAFF`. Un usuario normal es redirigido al dashboard sin ver la sección.
- **Menú y alcance exclusivos de staff:** la sesión `STAFF` muestra solo el enlace **Administración** (sin selector de workspace); cualquier ruta del CRM o de cuenta (`/`, `/clientes`, `/equipo`, `/precios`, `/login`, etc.) la redirige a `/admin`. Las APIs del CRM responden `403` para `STAFF`, salvo `/api/admin/*`, `/api/auth/*`, `/api/health` y `/api/registro`. Durante una impersonación la sesión opera como `USER` y usa el menú, las páginas y las APIs del usuario objetivo.

- **Promover o revocar staff:** `pnpm admin promote persona@dominio.cl` y `pnpm admin demote persona@dominio.cl`. `pnpm admin list` muestra el staff actual.
- **Panel:** métricas de cuentas (totales, verificadas, activas en 7 días y documentos), búsqueda por email, nombre o RUT, y listado paginado.
- **Detalle de usuario:** estado de la cuenta, último acceso y uso (clientes, deals, cotizaciones, facturas y productos).
- **Acciones de soporte**, disponibles solo desde el detalle del usuario:
  - **Suspender / reactivar:** la cuenta pierde el acceso de inmediato (login, sesión y JWT), con motivo opcional. No se puede suspender la propia cuenta ni a otro miembro del staff.
  - **Revocar sesiones:** invalida los JWT activos; el usuario debe iniciar sesión de nuevo.
  - **Reenviar verificación:** envía un nuevo enlace al correo pendiente (requiere un transporte de correo configurado).
  - **Generar enlace de restablecimiento:** token de un solo uso válido 60 minutos para compartir por un canal seguro.
  - **Notas internas:** contexto de soporte visible solo para staff.
  - **Impersonar cuenta:** inicia una sesión de hasta 30 minutos como el usuario, con motivo obligatorio. Muestra un banner permanente con cuenta atrás y salida explícita, queda auditada al iniciar, finalizar o expirar, y no concede acceso al backoffice ni permite impersonar a otro staff, a la propia cuenta o a cuentas suspendidas.
- **Auditoría:** cada consulta al detalle y cada acción quedan registradas en `admin_audit_logs` con staff, usuario objetivo, IP, fecha y metadatos.
- El rol se valida en la base de datos en cada acceso al backoffice; revocar `STAFF` surte efecto de inmediato. El rol de la sesión se refresca cada 5 minutos para la navegación.
- La cabecera muestra siempre el nombre y el rol (`Staff`/`Usuario`) de la sesión actual.
- **Antiabuso:** el registro bloquea dominios desechables y limita cuentas por IP y por dispositivo; los envíos de correo tienen cuota diaria por cuenta con suspensión automática al excederla.
- **Runbook de soporte:** criterios de suspensión, procedimientos y macros de respuesta en [docs/runbook-soporte.md](docs/runbook-soporte.md).

## 🏢 Workspaces y equipos

Cada cuenta pertenece a un **workspace**, que agrupa los datos de negocio (clientes, deals, cotizaciones, facturas, productos, interacciones y recordatorios). Desde la 7.2 la aplicación lee y escribe **por workspace**, con el flag `WORKSPACES` como interruptor de lecturas.

- **Modelos:** `workspaces` (nombre y `slug` único), `memberships` (rol `OWNER`, `ADMIN` o `MEMBER` por usuario), `invitations` (email, rol, hash SHA-256 del token, caducidad a 7 días, `acceptedAt`, `acceptedByUserId` y `revokedAt`), `workspace_email_configs` (configuración y secretos cifrados del correo propio, máximo una por workspace) y `workspace_audit_logs` (auditoría de la composición del tenant, separada de `AdminAuditLog`).
- **`workspaceId` en las tablas de negocio:** es nullable y convive con `userId`, que se conserva como autor del registro para poder auditar quién creó cada cosa.
- **Contexto de tenant (`TenantScope`):** cada petición resuelve `userId`, `workspaceId` y `mode` desde la sesión. El `workspaceId` activo se valida contra `memberships` en base de datos, aunque viaje en el JWT: revocar una membership surte efecto de inmediato y un token manipulado no da acceso. Si un usuario no tiene workspace, se le crea el personal (autocuración).
- **Flag `WORKSPACES`:** con `WORKSPACES=true` las lecturas filtran por `workspaceId`; apagado (por defecto) filtran por `userId`, que es el comportamiento previo. Las **escrituras siempre** guardan `workspaceId` y `userId`, así que los datos quedan completos al activar el flag. El servidor E2E de Playwright lo activa.
- **Numeración y códigos por workspace:** `document_sequences` usa la clave `(workspaceId, type, year)`, y los números de cotización/factura y el código de producto son únicos por workspace. No dependen del flag: la numeración es una garantía de integridad.
- **Colaboración real:** para que dos miembros de un mismo workspace compartan datos hay que activar `WORKSPACES=true`. Con el flag apagado (valor por defecto) las lecturas siguen filtrando por `userId` aunque compartan workspace; no es una fuga (cada uno ve solo lo suyo), pero tampoco es trabajo compartido.
- **Roles y permisos:** `OWNER` puede todo, incluida la transferencia de propiedad; `ADMIN` gestiona miembros e invitaciones de rango `MEMBER`, los datos del CRM y el correo del workspace, sin tocar al `OWNER` ni a otros `ADMIN`; `MEMBER` usa el CRM y ve el equipo, sin gestionarlo ni acceder a `/ajustes/correo`. El rol se lee de `memberships` en cada petición, nunca del JWT, y los endpoints de gestión responden `403` sin permiso. La matriz vive en `src/lib/workspaces/permissions.ts`.
- **Invitaciones:** el email se normaliza y valida; no se invita a miembros existentes ni se duplica una pendiente. El token en claro (64 hex) solo viaja en el correo; en base de datos se guarda su hash SHA-256 y caduca en 7 días. Reenviar regenera el token y revoca la anterior; revocar deja el enlace inutilizable. La aceptación es atómica y de un solo uso, exige sesión con el email invitado, crea la membership de forma idempotente y cambia el workspace activo. El enlace conserva `callbackUrl` al pasar por login o registro. Hay rate limit específico y cada paso queda auditado.
- **Transferencia de propiedad:** solo el `OWNER` puede iniciarla hacia otro miembro; se ejecuta en una transacción serializable que deja al objetivo como `OWNER` y al anterior como `ADMIN`, garantizando exactamente un propietario. Un cambio de rol normal nunca asigna ni quita la propiedad.
- **Auditoría del equipo:** `workspace_audit_logs` registra invitación enviada/reenviada/revocada/aceptada, cambios de rol, expulsiones y transferencias con actor, objetivo, IP, fecha y metadatos.
- **Workspace personal:** toda cuenta nueva recibe el suyo con rol `OWNER` en la misma transacción que la creación del usuario, así que nunca quedan cuentas huérfanas. La creación fuera de transacción tolera carreras por la restricción única releyendo la membership.
- **Cambio de workspace:** el selector del sidebar actualiza el `workspaceId` de la sesión mediante un server action que valida la membership y refresca los datos. Durante una impersonación el workspace activo es el del usuario objetivo y el selector queda bloqueado.
- **Backfill:** la migración `20261215211706_fase7_workspaces_schema` crea el workspace personal de cada usuario existente y asocia sus registros de negocio. Es idempotente: se puede reejecutar sin duplicar nada.
- **Operación:** `pnpm workspace verify` informa de los registros que siguen sin workspace y `pnpm workspace backfill` los asocia (sin tocar nada si ya están correctos).

```bash
# Audita que ningún registro quede sin workspace
pnpm workspace verify

# Crea los workspaces que falten y asocia los registros huérfanos
pnpm workspace backfill
```
## 💳 Planes, cuotas y facturación

Los planes viven en `src/lib/billing/plans.ts`, las reglas puras en `src/lib/billing/entitlements.ts` y el consumo por workspace en `src/lib/usage.ts`. Cada workspace tiene una suscripción y una cuota compartida por todos sus miembros.

| Plan | Precio (CLP, sin IVA) | Miembros | Clientes / productos | Cotizaciones/mes | Facturas/mes | Correos/mes | Exportaciones/mes |
|---|---|---|---|---|---|---|---|
| **Free** | $0 | 1 | 5 | 3 | 1 | 20 | 3 |
| **Pro** | $9.900 / mes | 1 | Ilimitados | 100 | 50 | 500 | 100 |
| **Agency** | $4.900 / asiento / mes | Hasta 5 asientos | Ilimitados | Ilimitadas | Ilimitadas | 2.000 | Ilimitadas |

- **Trial de 14 días:** todo workspace nuevo arranca en `PRO` `TRIALING`; al vencer pasa a `FREE` sin borrar datos. Los workspaces existentes al migrar quedan `PRO` grandfathered.
- **Cuotas:** el mes calendario es UTC y se cuenta por `workspaceId`, incluso con `WORKSPACES` apagado. La cuota diaria antiabuso de 50 correos/24 h se suma como techo de seguridad independiente.
- **Precio por asiento:** Agency cuesta $4.900 por asiento/mes con mínimo de 1 y máximo de 5 ($24.500/mes). Aceptar invitaciones o expulsar miembros registra el cambio de asientos en `subscription_events`.
- **Límites y 402:** los límites bloquean escrituras nuevas (clientes, cotizaciones, facturas, productos, correos, exportaciones y miembros al invitar/aceptar), nunca lecturas ni borran datos. La API responde `402` con `{ error, code: "LIMIT_REACHED", resource, plan, limit, used, cta }`; formularios y exportaciones muestran un aviso con enlace a `/precios`.
- **Asignación manual:** staff cambia el plan desde `/admin/usuarios/[id]` (`CAMBIAR_PLAN`, auditado en `admin_audit_logs`) o con `pnpm plan set`. Cada cambio guarda en la misma transacción un evento en `subscription_events` (plan, estado, asientos, actor y metadatos).
- **Fallback sin workspace:** las cuentas legadas sin membership aprovisionan su workspace personal (con trial Pro) al resolver facturación; `pnpm workspace backfill` repara en bloque. La migración `20261223120000_fase7_billing_workspace` crea `subscription_events`, fotografió las suscripciones existentes y cubrió workspaces sin suscripción.

```bash
pnpm plan list
pnpm plan show persona@dominio.cl
pnpm plan set persona@dominio.cl PRO
pnpm plan history persona@dominio.cl
```

## 📋 Requisitos Previos

- Node.js (v22 recomendado)
- pnpm (`npm install -g pnpm`)
- Instancia de PostgreSQL (local o Neon)

## ⚙️ Configuración e Instalación Local

1. **Clonar el repositorio e instalar dependencias:**

   ```bash
   git clone <URL_DEL_REPOSITORIO>
   cd crm-freelancer
   pnpm install
   ```

2. **Configurar variables de entorno:**

   ```bash
   cp .env.example .env
   ```

   Edita `.env` con tu `DATABASE_URL` y genera un `AUTH_SECRET` seguro:

   ```bash
   openssl rand -base64 48
   ```

3. **Aplicar migraciones y generar el cliente Prisma:**

   ```bash
   pnpm exec prisma migrate deploy
   pnpm exec prisma generate
   ```

4. **Ejecutar el seed (opcional, solo desarrollo):**

   El seed está bloqueado en producción (`NODE_ENV=production`) salvo que se defina `ALLOW_SEED=true`, y exige `SEED_PASSWORD` de al menos 16 caracteres. Es idempotente: usa IDs fijos y `upsert`, así que se puede ejecutar varias veces sin duplicar datos.

   ```bash
   SEED_EMAIL="dev@example.invalid" SEED_PASSWORD="tu-password-seguro-de-16-chars" pnpm run seed
   ```

   > Si ya tienes una base de datos creada sin historial de migraciones, marca la migración inicial como aplicada antes de seguir: `pnpm exec prisma migrate resolve --applied 20261211000000_init`.

5. **Iniciar el servidor de desarrollo:**

   ```bash
   pnpm run dev
   ```

   Disponible en [http://localhost:3000](http://localhost:3000).

## ✉️ Configuración de correo (Resend, SMTP y mock)

El transporte se selecciona con `EMAIL_TRANSPORT`:

- `resend` (recomendado en producción): API REST de Resend con dominio propio verificado.
- `smtp`: SMTP genérico (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_SECURE`). Sin `SMTP_HOST` conserva compatibilidad con Gmail usando `GMAIL_USER` y `GMAIL_APP_PASSWORD`.
- `mock`: simula el envío en desarrollo, tests y E2E (`E2E=true`). En producción sin `E2E=true` se rechaza.

### Resend y dominio propio

1. Crea una cuenta en Resend y agrega tu dominio del producto.
2. Publica los registros DNS que indica Resend: **SPF**, **DKIM** y **DMARC** (`v=DMARC1; p=none` al inicio, luego endurecer). Espera a que el dominio figure como verificado.
3. Configura las variables:

```env
APP_URL="https://crm.tudominio.cl"
EMAIL_TRANSPORT="resend"
EMAIL_FROM="CRM Freelancer <hola@tudominio.cl>"
EMAIL_FROM_NAME="CRM Freelancer"
RESEND_API_KEY="re_..."
RESEND_WEBHOOK_SECRET="whsec_..."
# Opcional: restringe quién puede enviar. Sin esto, cualquier usuario autenticado puede hacerlo.
# EMAIL_ALLOWED_USERS="tu@tudominio.cl"
```

4. En Resend → **Webhooks**, apunta a `https://crm.tudominio.cl/api/webhooks/resend` con los eventos `email.sent`, `email.delivered`, `email.delivery_delayed`, `email.bounced`, `email.complained` y `email.failed`, y copia el secreto `whsec_...` a `RESEND_WEBHOOK_SECRET`.

### Correo propio por workspace

- En **Ajustes → Correo del workspace** (`/ajustes/correo`), los `OWNER` y `ADMIN` eligen entre la configuración de la plataforma, **Resend propio**, **Gmail por SMTP** o **SMTP genérico**. `MEMBER` no ve la pantalla ni puede llamar a la API (`403`).
- Requiere `EMAIL_CONFIG_ENCRYPTION_KEY` (32 bytes en base64, p. ej. `openssl rand -base64 32`). Los secretos se cifran con AES-256-GCM, nunca se devuelven en la API ni se muestran en la UI, logs o auditoría; al editar, dejar un secreto vacío conserva el guardado.
- Los correos de negocio (`quote`, `invoice`, `manual`, `test`, `invitation`) usan la configuración activa del workspace o, si no existe, la de plataforma. Si la configuración propia falla, el envío se marca `FAILED` visible y no hay fallback silencioso.
- Los correos de autenticación (`auth_verification`, `auth_password_reset`, `auth_welcome`) siempre usan la configuración de plataforma.
- Resend propio usa `POST /api/webhooks/resend/[configId]` con el secreto de su configuración; sin secreto los envíos funcionan pero no se actualizan rebotes ni quejas. Gmail y SMTP genérico solo registran `SENT`/`FAILED`.
- El SMTP de workspace exige TLS, hosts públicos, puertos `25`, `465`, `587` o `2525` y valida DNS en cada conexión rechazando IPs privadas o reservadas.
- Las cuotas no cambian: solo `quote`, `invoice`, `manual` y `test` consumen cuota; `auth_*` e `invitation` se registran sin descontar cupo. La prueba de configuración consume un envío `test` y tiene rate limit propio.
- En E2E (`E2E=true`) el transporte de workspace se simula con `mock` conservando remitente y `replyTo`.

Especificación de referencia: [`WORKSPACE_EMAIL.md`](WORKSPACE_EMAIL.md).

### Comportamiento

- Sin correo propio activo, los correos salen desde `EMAIL_FROM` y en cotizaciones, facturas y correos manuales el `replyTo` es el email del usuario autenticado. Con configuración de workspace activa se usa su remitente y su `replyTo` configurado (o el del usuario si no definió uno).
- La verificación de email es obligatoria en producción por defecto; solo se desactiva con `REQUIRE_EMAIL_VERIFICATION="false"`. En desarrollo/test se activa con `"true"`.
- El login distingue una cuenta sin verificar y ofrece reenviar el enlace en `/reenviar-verificacion` (rate limit por IP y por correo, respuesta anti-enumeración).
- Al verificar la cuenta se envía una plantilla de bienvenida (best-effort).
- Cada envío queda en `email_sends` con proveedor, `providerMessageId`, asunto, estado (`PENDING`, `SENT`, `DELIVERED`, `DELAYED`, `BOUNCED`, `COMPLAINED`, `FAILED`), origen (`configSource` `PLATFORM`/`WORKSPACE`), `emailConfigId` y `fromEmail`. El webhook actualiza el estado de forma idempotente; rebotes y quejas no rompen el flujo. Los correos de autenticación e invitaciones se registran pero no consumen la cuota del plan ni la cuota diaria.
- Cuota antiabuso por cuenta: 50 correos facturables en 24 horas (`EMAIL_DAILY_QUOTA`). Al superarla, la cuenta se suspende automáticamente y queda auditada.
- El compositor, el envío de documentos y el botón de prueba están en `/correos`.
- Si el transporte no está configurado y el workspace no tiene configuración propia, la app funciona igual y `/correos` muestra un aviso; el registro, el reset y el reenvío no envían correo.
- En producción ya no se depende de `GMAIL_APP_PASSWORD`: solo se usa si se elige explícitamente `EMAIL_TRANSPORT="smtp"` sin `EMAIL_FROM` como compatibilidad legada.

## 📜 Scripts Disponibles

- `pnpm run dev`: Inicia el servidor de desarrollo (Next.js + Turbopack).
- `pnpm run build`: Genera el build de producción.
- `pnpm run start`: Inicia el servidor de producción.
- `pnpm run lint`: Ejecuta ESLint.
- `pnpm test`: Ejecuta las pruebas unitarias con Vitest.
- `pnpm run test:watch`: Vitest en modo watch durante el desarrollo.
- `pnpm run test:e2e`: Compila la aplicación y ejecuta la suite E2E de Playwright.
- `pnpm run test:e2e:ui`: Abre el modo interactivo de Playwright.
- `pnpm run test:e2e:install`: Instala Chromium y FFmpeg para los diagnósticos.
- `pnpm run test:e2e:report`: Abre el último informe HTML de Playwright.
- `pnpm exec tsc --noEmit`: Verifica tipos con TypeScript.
- `pnpm run seed`: Carga datos de ejemplo (idempotente, solo desarrollo).
- `pnpm admin list|promote|demote <email>`: Gestiona el rol `STAFF` del backoffice.
- `pnpm workspace backfill|verify`: Crea los workspaces personales que falten y audita que ningún registro quede sin workspace.
- `pnpm plan list|show|set|history <email>`: Lista suscripciones, muestra el plan efectivo y precio de lista, asigna un plan (`FREE`/`PRO`/`AGENCY`) y consulta el historial de suscripción.
- `pnpm run postinstall`: Ejecuta `prisma generate`.

## 🧪 Pruebas

### Unitarias e integración

Las pruebas unitarias usan [Vitest](https://vitest.dev/) y cubren la lógica crítica sin necesidad de base de datos: numeración de documentos, máquina de estados de cotizaciones, facturas vencidas, rangos de reportes, exportación CSV, validaciones Zod, rate limiting, permisos de correo, lectura de cuerpos HTTP, catálogo de productos, antiabuso, workspaces (slug, plan de backfill, alcance de tenant, contexto validado contra memberships, numeración y códigos por workspace), matriz de permisos de equipo, invariantes de propietario, tokens y reglas de invitaciones y redirecciones seguras, planes, precios por asiento, entitlements, trial, payload 402, reconocimiento de límites en cliente, fallback de billing, historial de suscripciones, navegación por rol con bloqueo de rutas/API para staff y correo por workspace (resolución por `kind`, cifrado AES-256-GCM, validación SMTP/SSRF, webhook por configuración, permisos, API y seguimiento sin secretos). La suite actual contiene **294 pruebas**.

```bash
pnpm test
```

Se ejecutan también en CI en cada push y pull request. La configuración está en `vitest.config.mts`.

### E2E con Playwright

La suite E2E ejecuta la aplicación real en modo producción y usa una base de datos aislada. Cubre **32 pruebas** sobre los flujos críticos:

- login válido, inválido, bloqueo de cuenta sin verificar y reenvío de verificación con rate limit;
- registro con un dominio de correo desechable;
- crear, editar y eliminar clientes;
- crear una cotización, cambiar su estado y descargar el PDF;
- facturar desde una cotización sin duplicar el impuesto;
- crear y enviar una factura, comprobando `sentAt`;
- exportar deals y facturas a CSV y validar cabecera y contenido;
- administración: control de acceso, auditoría, suspensión/reactivación, impersonación y workspace personal con rol `OWNER`; menú exclusivo de staff, redirección de rutas CRM a `/admin` y bloqueo de APIs CRM con `403`;
- workspaces: aislamiento entre workspaces en lecturas, API y detalle ajeno, y cambio de workspace desde el sidebar con datos refrescados y persistentes tras recargar.
- equipo: invitar por correo y aceptar la invitación como segundo usuario, workspace compartido con `WORKSPACES=true`, `MEMBER` bloqueado en la API (403), revocación de invitación, cambio de rol auditado y transferencia de propiedad con un único propietario;
- planes y cuotas: dashboard con uso y aviso al 100%, `402 LIMIT_REACHED` en API directa, aviso con CTA en la exportación de reportes, precio por asiento de Agency y asignación manual de Pro desde el backoffice con evento en el historial;
- correo por workspace: configuración Gmail desde `/ajustes/correo`, prueba con transporte mock, secreto cifrado y nunca expuesto, `MEMBER` bloqueado en UI y API (403), envío de cotización con identidad del workspace, correos de autenticación siempre por plataforma y vuelta a la configuración de plataforma.

```bash
# Instala el navegador una vez
pnpm run test:e2e:install

# E2E_DATABASE_URL debe apuntar a una base o schema aislado
E2E_DATABASE_URL="postgresql://user:password@localhost:5432/crm_e2e?schema=public" \
  pnpm run test:e2e
```

`E2E_DATABASE_URL` es obligatoria y nunca se deduce de `DATABASE_URL`, para evitar que una ejecución local afecte la base principal. El setup aplica migraciones, crea los usuarios (incluido uno pendiente de verificación y un `MEMBER` del workspace E2E), cliente, deal y factura de prueba, y los elimina al terminar. El correo se simula únicamente cuando `E2E=true` y `EMAIL_TRANSPORT=mock`, y Playwright activa `WORKSPACES=true` y define `EMAIL_CONFIG_ENCRYPTION_KEY` para su servidor web.

En fallos se guardan captura, vídeo y trace en `test-results/`, además de un informe HTML en `playwright-report/`. En CI se ejecutan en un job separado con PostgreSQL 16 como servicio y se suben los diagnósticos cuando el job falla.

## 📈 Observabilidad

- `GET /api/health` responde `200` con `{ status: "ok", database: "up", latencyMs, uptimeSeconds }` o `503` si la base de datos no responde.
- Los logs son JSON de una línea (`src/lib/logger.ts`) con `level`, `message`, `timestamp` y contexto. Ajusta el nivel con `LOG_LEVEL` (`debug`, `info`, `warn`, `error`).
- `src/instrumentation.ts` registra los errores no controlados con su ruta y `x-request-id`.

## 🗄️ Migraciones de base de datos

El historial vive en `prisma/migrations/`. No edites la base a mano: cambia `prisma/schema.prisma` y genera la migración.

```bash
# Desarrollo: crea y aplica la migración, y regenera el cliente
pnpm exec prisma migrate dev --name descripcion_del_cambio

# Producción / CI: aplica las migraciones pendientes
pnpm exec prisma migrate deploy
```

Para revisar el estado: `pnpm exec prisma migrate status`. Si la base ya existía antes de tener migraciones, marca la inicial como aplicada con `prisma migrate resolve --applied 20261211000000_init`.

La migración `20261213000000_fase2_email_auth` añade `users.emailVerified`, `users.tokenVersion`, `invoices.sentAt` y la tabla `verification_tokens`.

La migración `20261214000000_fase4_products` añade la tabla `products`; es aditiva y no modifica `quotes` ni `invoices`. Las referencias de producto en cotizaciones se guardan como `productId` opcional dentro del JSON `items`, sin normalizar las líneas.

La migración `20261215211706_fase7_workspaces_schema` añade las tablas `workspaces`, `memberships` e `invitations`, y la columna nullable `workspaceId` en las tablas de negocio. Incluye el backfill que da a cada usuario un workspace personal con rol `OWNER` y asocia sus registros; es idempotente.

La migración `20261216090000_fase7_workspace_context` pasa la unicidad de numeración y códigos a clave de workspace (`document_sequences`, `quotes`, `invoices` y `products`). Reaplica el backfill de forma idempotente, fusiona secuencias duplicadas conservando el valor mayor y aborta con un mensaje claro si detecta números de documento repetidos dentro de un workspace.

La migración `20261216120000_fase7_team_roles` añade `workspace_audit_logs` y las columnas `invitations.acceptedByUserId` y `invitations.revokedAt`. Es aditiva y no requiere backfill.

La migración `20261216150000_fase3_planes_cuotas` crea `subscriptions` y `usage_events`, añade `workspaceId` a `email_sends` y marca los workspaces existentes como `PRO` grandfathered.

La migración `20261223120000_fase7_billing_workspace` crea `subscription_events` (historial inmutable de plan, estado, asientos, actor y metadatos), inserta una fotografía `SUBSCRIPTION_MIGRATED` por cada suscripción existente y asigna `PRO` grandfathered a los workspaces que hubieran quedado sin suscripción.

La migración `20261228130000_workspace_email_config` crea `workspace_email_configs` (configuración y secretos cifrados de correo propio por workspace), los enums `WorkspaceEmailProvider` y `EmailConfigSource`, y añade a `email_sends` las columnas `configSource` (por defecto `PLATFORM`), `emailConfigId` y `fromEmail`. Es aditiva y no requiere backfill.

## 🤝 Reglas de Contribución y Codificación

- **TypeScript Estricto:** Tipos e interfaces explícitos en toda la aplicación.
- **UI:** Uso estricto de **Shadcn UI** y clases utilitarias de **Tailwind CSS** (sin CSS personalizado).
- **Base de Datos:** Cambios mediante `prisma/schema.prisma` y migraciones; consultas con Prisma Client (sin SQL crudo) y validación Zod previa.
- **Nomenclatura:** `camelCase` para variables y campos, `PascalCase` para modelos, `kebab-case` para archivos y rutas.
