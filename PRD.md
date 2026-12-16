# Product Requirements Document (PRD) — CRM Freelancer

> **Última actualización:** 15 de diciembre de 2026.
> Este documento describe el producto tal como está implementado en `develop`; la **Fase 4 (catálogo de productos)** está completada y los **E2E con Playwright (R-37)** están cerrados. Para el historial de hallazgos y el roadmap, ver [`REVISION.md`](REVISION.md).

## 1. Resumen

CRM minimalista en español para freelancers, agencias pequeñas y negocios de servicios. Cubre el ciclo desde el primer contacto hasta la cotización, el envío por correo, la facturación y el seguimiento, sin la complejidad de un CRM corporativo.

## 2. Stack técnico

- **Frontend:** React 19, Next.js 16 (App Router, Server Components), Tailwind CSS y Radix UI.
- **Backend:** Route Handlers de Next.js con validación Zod.
- **Base de datos:** PostgreSQL con Prisma ORM y migraciones versionadas.
- **Autenticación:** Auth.js v5 (beta) con estrategia JWT y credenciales (bcrypt).
- **UI:** dnd-kit para el Kanban, React Hook Form + Zod para formularios, Recharts para reportes.
- **Documentos:** PDF generado en servidor con `@react-pdf/renderer`.
- **Correo:** Gmail SMTP con contraseña de aplicación (Nodemailer).
- **Moneda:** peso chileno (CLP) sin decimales, con formato `es-CL` y redondeo a pesos enteros en cliente y servidor.
- **Pruebas:** Vitest 5 para lógica unitaria e integración, y Playwright 1.66 (Chromium) para E2E contra la aplicación real.

## 3. Modelo de datos

Todas las entidades de negocio pertenecen a un `User` y se filtran por `userId`.

- **User:** cuenta del freelancer. Incluye `emailVerified` y `tokenVersion` (revocación de sesiones).
- **Client:** cliente unificado para **personas y empresas** (`type`, `name`, `taxId`, email, teléfono, contacto, web, dirección y notas). No existen entidades separadas de “Company” y “Contact”.
- **Deal:** oportunidad del pipeline con valor, etapa, cliente opcional, descripción y fecha estimada de cierre.
- **Quote:** cotización asociada a un deal, con ítems JSON, subtotal, impuesto, `taxRate`, total, estado y fecha de envío.
- **Invoice:** factura asociada a un deal y opcionalmente a una cotización, con vencimiento, estado, `taxRate` y fecha de envío.
- **Interaction:** historial de contacto (`EMAIL`, `LLAMADA`, `REUNION`, `NOTA`, `WHATSAPP`) ligado a cliente y/o deal.
- **Reminder:** recordatorio de seguimiento ligado a un deal.
- **DocumentSequence:** secuencia atómica por usuario, tipo y año para numerar cotizaciones y facturas sin colisiones.
- **Product (Fase 4 completada):** catálogo de productos y servicios **sin control de stock**. Guarda `code` (único por usuario), `name`, `description`, `unitPrice` (neto) y `taxRate` de referencia. Los ítems de cotización guardan un snapshot con `productId` opcional, por lo que cambiar o archivar un producto no altera documentos ya emitidos.
- **VerificationToken:** token de un solo uso (hash SHA-256) para verificar email o restablecer contraseña.

## 4. Funcionalidades

### 4.1 Autenticación y cuentas

- Registro con email y contraseña (mínimo 12 caracteres) y respuesta anti-enumeración.
- Verificación de email opcional mediante `REQUIRE_EMAIL_VERIFICATION`; el correo se envía al registrarse.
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
- Numeración atómica por usuario y año (`COT-YYYY-NNN`, `FAC-YYYY-NNN`), sin límite de 999.
- Máquina de estados de cotización y sincronización controlada de la etapa del deal.
- Facturas que pueden crearse desde un deal o una cotización, con vencimiento y estados `PENDIENTE`, `PAGADA`, `VENCIDA` y `CANCELADA`.
- Marcado automático de facturas vencidas al listar o leer.
- Descarga de PDF generado en servidor y envío por correo con el PDF adjunto.

### 4.6 Interacciones y recordatorios

- Registro de interacciones y recordatorios desde el detalle del deal.
- Visualización en dashboard y en la vista 360° del cliente.

### 4.7 Correos

- Página `/correos` con compositor, historial de envíos y avisos de configuración SMTP.
- Envío manual y envío de cotizaciones/facturas; cada envío queda registrado como interacción `EMAIL`.
- Solo la cuenta configurada o las incluidas en `EMAIL_ALLOWED_USERS` pueden enviar.

### 4.8 Productos — catálogo sin stock (Fase 4, completada)

- CRUD de productos por usuario con **código, nombre, descripción, precio unitario neto e IVA de referencia (19% en Chile)**. No hay stock, almacenes, movimientos ni unidades de medida.
- El código es **obligatorio y único por usuario**; el formulario sugiere uno automático (`PROD-001`, `PROD-002`…) si se deja vacío y la base de datos garantiza la unicidad.
- El precio se puede introducir **neto o con IVA**; el otro se calcula con la tasa del producto y solo se persiste el neto para evitar inconsistencias.
- **Archivar en lugar de borrar:** los productos archivados desaparecen de los selectores pero se conservan para el historial. Se pueden reactivar.
- **Integración con cotizaciones:** selector de producto por línea y botón "Agregar desde catálogo" con multi-selección. Al elegir un producto se copian nombre y precio neto (editables) y se guarda `productId` como referencia.
- **IVA global:** la cotización mantiene un único `taxRate`, con 19% por defecto (IVA chileno). El IVA del producto solo lo sugiere al añadir la primera línea; si se mezclan productos con tasas distintas, se aplica el IVA global y la UI muestra un aviso.
- Los PDFs, correos y la facturación desde cotización no cambian: heredan los ítems y el IVA global.

**Fuera de alcance de la Fase 4:** stock, almacenes, categorías, unidades de medida, imágenes, importación CSV, historial de precios y monedas múltiples.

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

## 5. Seguridad y calidad

- Aislamiento por workspace activo (o por `userId` con `WORKSPACES` apagado) y validación de propiedad de relaciones (clientes, deals, cotizaciones): las lecturas usan `TenantScope` y las escrituras guardan `workspaceId` y `userId`, con la membership validada contra la base en cada petición.
- Validación Zod y límite de payload (1 MB) en las mutaciones.
- Protección CSRF por origen, CSP con nonce por petición y cabeceras de seguridad.
- Cookies `HttpOnly`, `SameSite=Lax` y `Secure`/prefijo `__Host-` en producción.
- `Cache-Control: no-store` en respuestas autenticadas.
- Pruebas unitarias con Vitest (163 pruebas) y E2E con Playwright (21 pruebas) en CI, además de `tsc`, ESLint y auditoría de dependencias.
- La suite E2E usa una base de datos aislada (`E2E_DATABASE_URL` obligatoria), SMTP simulado solo con `E2E=true` + `EMAIL_TRANSPORT=mock`, guarda captura/vídeo/trace en fallo y corre en un job de CI separado con PostgreSQL 16.
- Healthcheck `/api/health` y logs estructurados en JSON.

## 6. Limitaciones y siguientes pasos

- El tenant de datos es el workspace activo, con roles `OWNER`, `ADMIN` y `MEMBER` en `memberships`, matriz de permisos, invitaciones y auditoría de equipo desde la Fase 7.3. La colaboración real entre miembros necesita `WORKSPACES=true`; con el flag apagado las lecturas siguen separadas por `userId`. Existe además un rol global `STAFF` para el backoffice de administración, sin permisos sobre los datos de cada cuenta.
- El rate limiting distribuido requiere configurar Redis/Upstash; sin ello usa memoria del proceso.
- Los ítems de cotización/factura se guardan como JSON (con `productId` opcional desde la Fase 4), lo que limita los reportes agregados por producto; normalizar las líneas queda como mejora futura.
- No hay adjuntos de archivos en deals/clientes ni integración con pasarelas de pago.
- El correo depende de Gmail SMTP (límite diario y posible bloqueo de puertos salientes en algunos hostings).
- Roadmap de conversión a SaaS por fases: [`SAAS_ROADMAP.md`](SAAS_ROADMAP.md).
