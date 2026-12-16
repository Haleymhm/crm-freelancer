# Revisión técnica — CRM Freelancer

> **Fecha de la revisión inicial:** 11 de diciembre de 2026
> **Última actualización:** 15 de diciembre de 2026
> **Rama actual:** `develop` (Fase 4 en `88a16aa`; R-37 cerrado el 15-dic-2026)
> **Alcance:** revisión estática del código, configuración, esquema Prisma, API routes, UI, CI y documentación, seguida de la implementación por fases del roadmap.
> **Estado del árbol al iniciar:** limpio (`git status` sin cambios).
> **Cambios realizados durante la revisión inicial:** ninguno sobre el código. Solo se arrancó `next dev` para verificar CSP/nonce y se eliminó el `AGENTS.md` autogenerado por Next.

---

## 1. Resumen ejecutivo

El proyecto tiene una base sólida: Next.js 16.4.6, React 19, TypeScript estricto, Zod, Prisma con PostgreSQL, aislamiento por `userId`, protección CSRF por origen, CSP con nonce, cabeceras de seguridad, `Cache-Control: no-store` y CI con auditoría de dependencias.

Sin embargo, hay **tres bugs funcionales graves** que afectan el uso real:

1. La numeración de cotizaciones y facturas se rompe cuando existe más de un usuario.
2. Al facturar desde una cotización se aplica el impuesto dos veces.
3. La etapa `NEGOCIACION` no existe en el Kanban, por lo que esos deals desaparecen de la vista.

Además, faltan **migraciones de Prisma**, **índices de base de datos**, **pruebas automatizadas** y la UI de **interacciones/recordatorios** está implementada pero desconectada. El hardening de API no es uniforme: varias rutas siguen sin límite de payload ni rate limiting, aunque `AUDITORIA.md` los marca como completados.

La recomendación es resolver primero los bloqueantes, luego la capa de datos/arquitectura y después las mejoras de producto y seguridad de cuentas.

---

## 2. Verificaciones realizadas

- Lectura completa de `package.json`, `prisma/schema.prisma`, `prisma/seed.ts`, `next.config.js`, `src/proxy.ts`, `src/lib/*`, todas las API routes, páginas y componentes principales.
- Revisión de `.github/workflows/ci.yml`, `.github/dependabot.yml`, `pnpm-workspace.yaml`, `.env.example`, `.gitignore`, `README.md`, `PRD.md`, `AUDITORIA.md` y `SEND_EMAIL.md`.
- Arranque de `next dev` en el puerto 3101 y petición a `/login`:
  - HTTP 200.
  - El nonce de la CSP coincide con el nonce aplicado a los `<script>` en la misma petición.
  - Se confirmó que el mecanismo de nonce funciona en desarrollo.
- Comprobación de que no existe `prisma/migrations/`.
- Comprobación de que `tsconfig.tsbuildinfo` está trackeado en git.
- Comprobación de dependencias y componentes sin uso.
- No se ejecutó un build de producción completo durante esta revisión; la última verificación registrada del proyecto indicaba `lint`, `tsc` y `build` correctos.

---

## 3. Lo que ya está bien

- **Stack actualizado:** Next.js 16.4.6, React 19.3.1, next-auth 5.0.0-beta.32, Prisma 6.19.3, TypeScript 5.9.3.
- **Validación:** Zod en formularios y API routes, con `safeParse` y límites de tamaño en varias entidades.
- **Autorización:** las consultas filtran por `session.user.id`; las relaciones (`clientId`, `dealId`, `quoteId`) se verifican antes de persistir.
- **CSRF:** `isSameOrigin` valida `Origin` y `Sec-Fetch-Site` en mutaciones.
- **Cabeceras:** `X-Frame-Options`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, COOP, CORP, HSTS y CSP con nonce.
- **Sesión:** cookies `HttpOnly`, `SameSite=Lax`, `Secure` y prefijo `__Host-` en producción; `maxAge` de 8 horas.
- **Datos:** `Cache-Control: no-store` y `Vary: Cookie` en respuestas autenticadas.
- **Contraseñas:** bcrypt con coste 12, mínimo de 12 caracteres y bloqueo progresivo.
- **Seed:** bloqueado en producción y con contraseña obligatoria de 16 caracteres.
- **CI:** `tsc`, `lint`, `pnpm audit --prod` y verificación de cabeceras.
- **UI:** componentes Shadcn/Radix consistentes y una interfaz funcional.

---

## 4. Hallazgos

### 4.1 Bloqueantes funcionales

#### R-01 — La numeración de cotizaciones y facturas falla con más de un usuario

**Severidad:** crítica  
**Ubicación:** `src/app/api/cotizaciones/route.ts:39-69`, `src/app/api/facturas/route.ts:38-67`, `prisma/schema.prisma` (`Quote.quoteNumber`, `Invoice.invoiceNumber`).

**Problema:** `quoteNumber` e `invoiceNumber` son `@unique` globales, pero el generador busca el último número **solo del usuario actual**:

```ts
const lastQuote = await tx.quote.findFirst({
    where: {
        deal: { userId },
        quoteNumber: { startsWith: prefix },
    },
    orderBy: { quoteNumber: "desc" },
})
```

Si el usuario A crea `COT-2026-001`, el usuario B (sin cotizaciones) calcula también `001`, comprueba que existe, repite el mismo candidato 10 veces y termina lanzando error. El `POST` devuelve 500.

**Impacto:** el segundo usuario no puede crear cotizaciones ni facturas durante ese año. Es un fallo multi-tenant bloqueante.

**Problema adicional:** el orden por string se rompe al pasar de `999` a `1000` (`"COT-2026-999"` ordena antes que `"COT-2026-1000"`).

**Recomendación:**

- Añadir `userId` a `Quote` e `Invoice`.
- Usar `@@unique([userId, quoteNumber])` y `@@unique([userId, invoiceNumber])`.
- Generar números con una tabla de secuencias por usuario/año/tipo, actualizada de forma atómica en una transacción.
- Alternativa mínima: calcular el máximo global sin filtrar por usuario y mantener el `@unique` global.
- Añadir un test con dos usuarios creando documentos en el mismo año.

**Esfuerzo:** medio.

---

#### R-02 — Factura desde cotización aplica el impuesto dos veces

**Severidad:** crítica  
**Ubicación:** `src/components/facturas/invoice-form.tsx:140-151`, `src/app/api/facturas/route.ts:137-143`.

**Problema:** al seleccionar una cotización se reemplazan los ítems por una línea con `unitPrice = Number(selectedQuote.total)`. Ese total ya incluye impuesto, pero `taxRate` sigue en 16 y el servidor vuelve a calcular:

```ts
const subtotal = items.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0)
const tax = subtotal * ((taxRate ?? 16) / 100)
const total = subtotal + tax
```

**Impacto:** una cotización de 116 termina facturada por 134.56.

**Recomendación:**

- Copiar ítems, subtotal y tax de la cotización, sin recalcular.
- O crear un endpoint `POST /api/facturas/desde-cotizacion/[id]` que haga la conversión en servidor.
- Guardar `taxRate` en `Quote`/`Invoice` para no derivarlo de `tax/subtotal`.

**Esfuerzo:** bajo-medio.

---

#### R-03 — La etapa `NEGOCIACION` desaparece del Kanban

**Severidad:** alta  
**Ubicación:** `src/app/(dashboard)/pipeline/page.tsx:49-55`.

**Problema:** `DealStage` en Prisma incluye `NEGOCIACION`, pero `STAGES` define solo:

```ts
PROSPECTO
CONTACTADO
PROPUESTA_ENVIADA
CERRADO_GANADO
CERRADO_PERDIDO
```

Un deal en `NEGOCIACION` no pertenece a ninguna columna: no se muestra, no se puede arrastrar y no se puede editar desde el tablero.

**Recomendación:**

- Agregar la columna `NEGOCIACION`.
- Tipar `STAGES` con `DealStage` para que TypeScript detecte futuras omisiones.
- Revisar el ancho mínimo del tablero (`min-w-[1080px]`) al pasar de 5 a 6 columnas.

**Esfuerzo:** bajo.

---

#### R-04 — No existen migraciones de Prisma

**Severidad:** alta  
**Ubicación:** `prisma/` (solo `schema.prisma` y `seed.ts`), `README.md` (menciona `prisma migrate deploy`).

**Problema:** no hay carpeta `prisma/migrations`. En un entorno limpio, `prisma migrate deploy` no crea el esquema.

**Recomendación:**

- Generar una migración inicial (`prisma migrate dev --name init`) y commitearla.
- Añadir a CI una comprobación de drift (`prisma migrate diff`).
- Documentar el flujo de migraciones en el README.

**Esfuerzo:** bajo.

---

#### R-05 — Las transiciones de cotización pisan la etapa del deal

**Severidad:** alta  
**Ubicación:** `src/app/api/cotizaciones/[id]/route.ts:220-247`.

**Problema:**

- `ENVIADA` siempre fuerza `PROPUESTA_ENVIADA`, incluso si el deal ya estaba en `NEGOCIACION` o cerrado.
- `ACEPTADA` siempre fuerza `CERRADO_GANADO`, incluso si estaba `CERRADO_PERDIDO`.
- `RECHAZADA` no mueve el deal a `CERRADO_PERDIDO`.
- No se limpia `closedAt` si el deal se reabre por una transición.

**Recomendación:**

- Avanzar a `PROPUESTA_ENVIADA` solo desde `PROSPECTO` o `CONTACTADO`.
- No retroceder etapas ya avanzadas.
- Definir la transición de `RECHAZADA` y la limpieza de `closedAt`.
- Centralizar la máquina de estados en un módulo testeable.

**Esfuerzo:** bajo-medio.

---

#### R-06 — Borrado en cascada de documentos contables sin advertencia

**Severidad:** alta  
**Ubicación:** `src/app/(dashboard)/pipeline/page.tsx:191-195`, `prisma/schema.prisma` (`Deal` → `Quote`/`Invoice` con `onDelete: Cascade`).

**Problema:** el diálogo solo pregunta “¿Eliminar esta oportunidad?”. Al borrar un deal se eliminan también sus cotizaciones y facturas. Las facturas son documentos contables y no deberían desaparecer por un clic.

**Recomendación:**

- Mostrar cuántas cotizaciones/facturas se eliminarán.
- Implementar borrado lógico (`archivedAt`) o bloquear el borrado si hay facturas.
- Si se mantiene el cascada, exigir confirmación escribiendo el nombre del deal.

**Esfuerzo:** medio.

---

### 4.2 Base de datos y rendimiento

#### R-07 — Faltan índices en el esquema

**Severidad:** alta (a medida que crecen los datos)  
**Ubicación:** `prisma/schema.prisma`.

**Problema:** no hay ningún `@@index`. Las consultas más frecuentes filtran por `userId`, `dealId`, `clientId`, `stage`, `status`, `dueDate` y `completed`.

**Recomendación:** añadir, como mínimo:

```prisma
// Client
@@index([userId, createdAt])

// Deal
@@index([userId, stage])
@@index([userId, createdAt])
@@index([clientId])

// Quote
@@index([dealId])
@@index([status])

// Invoice
@@index([dealId])
@@index([status, dueDate])

// Interaction
@@index([userId, interactionDate])
@@index([dealId])
@@index([clientId])

// Reminder
@@index([userId, completed, dueDate])
@@index([dealId])
```

**Esfuerzo:** bajo.

---

#### R-08 — Cálculo de dinero con números flotantes

**Severidad:** media  
**Estado:** parcialmente resuelto (15-dic-2026).
**Ubicación:** `src/lib/money.ts`, rutas de cotizaciones/facturas, `src/lib/products/pricing.ts`, formularios.

**Problema:** los totales se calculan con `number` de JavaScript y luego se guardan en `Decimal`. Para montos simples funciona, pero puede producir diferencias de centavos.

**Resolución parcial:**

- `src/lib/money.ts` centraliza `roundMoney` (half-up), `calculateLineTotal` y `calculateTotals`; las líneas, el IVA y el total se redondean a pesos enteros antes de persistir, tanto en cotizaciones como en facturas.
- Los formularios y la conversión neto/bruto de productos usan el mismo redondeo.
- Queda pendiente evaluar `decimal.js` para operaciones muy grandes y añadir `currency` explícita en `Quote`/`Invoice`; hoy el producto es mono-moneda (CLP), así que no se persiste.

**Recomendación original:**

- Calcular en centavos enteros o con `decimal.js`.
- Redondear a 2 decimales en servidor (half-up).
- Guardar `taxRate` y `currency` en `Quote`/`Invoice`.
- Unificar el tipo de los importes en los DTOs (`number` o `string`, pero siempre el mismo).

**Esfuerzo:** medio.

---

#### R-09 — Listas sin paginación y respuestas demasiado grandes

**Severidad:** media-alta  
**Ubicación:** `src/app/api/deals/route.ts:19-51`, `src/app/api/clientes/route.ts:43-50`, `src/app/api/facturas/route.ts:76-80`, `src/app/api/interacciones/route.ts:33-37`, `src/app/api/recordatorios/route.ts:32-36`.

**Problema:** todos los `GET` devuelven la colección completa. `/api/deals` además incluye **todas** las cotizaciones con sus ítems JSON para cada deal.

**Impacto:** payload creciente, tiempos de respuesta altos y consumo de memoria en el navegador.

**Recomendación:**

- Paginación por cursor (`take`, `cursor`) con parámetros `limit`/`cursor`.
- Búsqueda y filtros en servidor.
- Para el pipeline, devolver solo la última cotización resumida (`take: 1`, sin `items`).
- Añadir índices (R-07).

**Esfuerzo:** medio.

---

#### R-10 — El estado `VENCIDA` no se actualiza automáticamente

**Severidad:** media  
**Estado:** resuelto (13-dic-2026).  
**Ubicación:** `src/app/api/facturas/[id]/route.ts:11-16`, `src/app/api/facturas/route.ts:156`.

**Problema:** una factura `PENDIENTE` con `dueDate` pasada sigue apareciendo como pendiente hasta que alguien la cambia manualmente a `VENCIDA`.

**Recomendación:**

- Calcular el estado derivado en lectura (`dueDate < now && status === PENDIENTE`).
- O ejecutar un job programado que marque vencidas.
- Restringir la creación a `PENDIENTE`; hoy el cliente puede crear directamente `PAGADA`, `VENCIDA` o `CANCELADA`.

**Esfuerzo:** bajo-medio.

---

#### R-11 — `items` como JSON limita reportes y validaciones

**Severidad:** baja-media  
**Ubicación:** `prisma/schema.prisma` (`Quote.items`, `Invoice.items`).

**Problema:** las líneas de cotización/factura se guardan como JSON. Es simple, pero impide consultas agregadas por producto/servicio y no tiene integridad referencial.

**Recomendación:** para el alcance actual puede mantenerse, pero si se planean reportes por ítem, migrar a un modelo `DocumentItem` con `documentType`, `documentId`, `description`, `quantity`, `unitPrice`, `total`.

**Esfuerzo:** alto.

---

#### R-12 — El seed no es idempotente y borra datos de otros usuarios

**Severidad:** alta en desarrollo/staging  
**Ubicación:** `prisma/seed.ts`.

**Problema:**

```ts
await prisma.deal.deleteMany({
    where: { title: { contains: "Seed Deal" } },
})
```

No filtra por `userId` y borra deals de **todos** los usuarios. Además, los deals se crean de nuevo en cada ejecución, duplicando datos.

**Recomendación:**

- Filtrar por `userId`.
- Usar `upsert` con IDs fijos (`seed-deal-1`, etc.).
- Añadir fixtures de cotizaciones, facturas, interacciones y recordatorios.
- Mantener el bloqueo de producción y `SEED_PASSWORD`.

**Esfuerzo:** bajo.

---

### 4.3 Arquitectura y API

#### R-13 — Las páginas cargan datos desde el cliente después del render

**Severidad:** media-alta  
**Ubicación:** `src/app/(dashboard)/clientes/page.tsx`, `pipeline/page.tsx`, `cotizaciones/page.tsx`, `facturas/page.tsx`, `reportes/page.tsx`.

**Problema:** todas usan `useEffect` + `fetch` al montar. Esto produce pantalla vacía inicial, cascadas de peticiones, estados de error silenciosos y ausencia de `loading.tsx`/`error.tsx`.

**Recomendación:**

- Migrar las lecturas a Server Components.
- Migrar las mutaciones a Server Actions o mantener las API routes y llamarlas desde acciones.
- Añadir `loading.tsx`, `error.tsx` y `not-found.tsx`.
- Mientras tanto, añadir estados de error con reintento y skeletons.

**Esfuerzo:** alto.

---

#### R-14 — Interacciones y recordatorios existen pero no tienen UI conectada

**Severidad:** alta (funcionalidad incompleta)  
**Ubicación:** `src/components/interacciones/*`, `src/components/recordatorios/*`.

**Problema:** `InteractionForm`, `InteractionList`, `ReminderForm` y `ReminderList` no se renderizan en ninguna página. El dashboard solo muestra los últimos registros; no hay forma de crear, completar, editar o borrar desde la interfaz.

**Recomendación:**

- Crear una vista de detalle de deal (`/pipeline/[id]` o drawer) con pestañas: información, cotizaciones, facturas, interacciones y recordatorios.
- Reutilizar los componentes existentes.
- Añadir también `description` y `expectedCloseDate` a esa vista.

**Esfuerzo:** medio.

---

#### R-15 — Boilerplate duplicado y hardening inconsistente en las API routes

**Severidad:** media-alta  
**Estado:** parcialmente resuelto (14-dic-2026). Todas las mutaciones de clientes, deals, cotizaciones, facturas, interacciones y recordatorios usan `readJsonBody` (límite de 1 MB) y `mutationLimiter`; auth y correo mantienen limitadores específicos. Los helpers `withAuth`/`apiError` para eliminar el boilerplate siguen pendientes.   
**Ubicación:** `src/app/api/clientes/route.ts:70`, `src/app/api/deals/route.ts:71`, `src/app/api/cotizaciones/route.ts:132`, `src/app/api/registro/route.ts:29`, `src/app/api/facturas/route.ts:99`.

**Problema:**

- `readJsonBody` (límite de 1 MB) solo se usa en facturas, interacciones y recordatorios.
- `mutationLimiter` solo se usa en `POST /api/facturas`.
- Clientes, deals, cotizaciones y registro siguen usando `request.json()` sin límite.
- Cada ruta repite auth, `isSameOrigin`, parseo y manejo de errores.

**Impacto:** `AUDITORIA.md` marca el rate limiting global y el límite de payload como completados, pero no es así.

**Recomendación:**

- Crear helpers `withAuth`, `withMutation`, `parseBody`, `apiError`.
- Aplicarlos a todas las mutaciones (`POST`, `PUT`, `PATCH`, `DELETE`).
- Usar `readJsonBody` en todas las rutas que lean JSON.

**Esfuerzo:** medio.

---

#### R-16 — Respuestas y tipos inconsistentes

**Severidad:** media  
**Ubicación:** API routes y páginas cliente.

**Problema:** unas rutas devuelven `{ success: true }`, otras la entidad completa. Los importes llegan como `string` o `number` según el caso. El frontend usa `Number(...)`, `any` y tipos duplicados.

**Recomendación:**

- Definir DTOs compartidos y un mapeo único Prisma → JSON.
- Normalizar `Decimal` a `number` o `string` en un solo lugar.
- Reutilizar tipos entre API y UI.
- Documentar el formato de error (`{ error, details? }`) y mantenerlo.

**Esfuerzo:** medio.

---

#### R-17 — Falta una vista de detalle de deal y de cliente

**Severidad:** media  
**Ubicación:** `src/app/(dashboard)/pipeline/page.tsx`, `src/app/(dashboard)/clientes/page.tsx`.

**Problema:** el pipeline solo muestra tarjetas y un diálogo de cotización. No hay detalle del deal con descripción, fecha estimada de cierre, interacciones, recordatorios ni facturas. Los clientes solo tienen tabla y formulario; no hay vista 360 con sus deals, documentos e historial.

**Recomendación:**

- Deal detail con pestañas.
- Client detail con deals, facturas, cotizaciones e interacciones.
- Añadir `expectedCloseDate` y `description` al formulario del pipeline.

**Esfuerzo:** medio-alto.

---

#### R-18 — El PDF se carga en el bundle inicial

**Severidad:** baja-media  
**Ubicación:** `src/components/cotizaciones/quote-detail-dialog.tsx:22`, `quote-pdf.tsx`.

**Problema:** `@react-pdf/renderer` se importa de forma estática en un componente cliente. Es una dependencia pesada que puede aumentar el bundle inicial.

**Recomendación:**

- Cargar `pdf` y `QuotePdf` con `dynamic import` al hacer clic en “Descargar PDF”.
- Añadir el link al DOM antes de `click()` y revocar el `ObjectURL` con un pequeño delay para Safari/Firefox.

**Esfuerzo:** bajo.

---

### 4.4 Seguridad y cuentas

#### R-19 — Registro sin verificación de email y respuesta anti-enumeración engañosa

**Severidad:** alta  
**Estado:** resuelto (13-dic-2026), con verificación opcional mediante `REQUIRE_EMAIL_VERIFICATION`.  
**Ubicación:** `src/app/api/registro/route.ts:39-65`, `src/app/(auth)/registro/page.tsx:53-55`, `src/app/(auth)/login/page.tsx`.

**Problema:** el endpoint responde 202 siempre, incluso si el email ya existe, pero **no envía ningún correo de verificación**. Alguien puede registrar el email de otra persona y bloquearla. Además, la página de login no lee `?registered=true`, así que el usuario no ve confirmación.

**Recomendación:**

- Implementar verificación con token de un solo uso (SMTP/Resend).
- O, como paso intermedio, devolver 409 y mostrar un mensaje claro (con el trade-off de enumeración).
- Mostrar el mensaje de registro exitoso en `/login`.

**Esfuerzo:** medio-alto.

---

#### R-20 — No hay recuperación de contraseña ni revocación de sesiones JWT

**Severidad:** media-alta  
**Estado:** resuelto (13-dic-2026).  
**Ubicación:** `src/lib/auth.ts`.

**Problema:** la estrategia es JWT. Si cambias la contraseña, los tokens existentes siguen siendo válidos hasta su expiración (8 horas). No existe flujo de reset.

**Recomendación:**

- Implementar reset de contraseña con token de un solo uso.
- Añadir `tokenVersion` al usuario y comprobarlo en el callback `jwt`, o migrar a sesiones de base de datos.

**Esfuerzo:** medio.

---

#### R-21 — Rate limiting y lockout en memoria

**Severidad:** media  
**Estado:** resuelto (14-dic-2026). `src/lib/rate-limit.ts` usa Redis/Upstash cuando existen `UPSTASH_REDIS_REST_URL`/`UPSTASH_REDIS_REST_TOKEN` (o `KV_REST_API_URL`/`KV_REST_API_TOKEN`), con scripts Lua atómicos, y cae al backend en memoria si no está configurado o si Redis falla.   
**Ubicación:** `src/lib/rate-limit.ts`.

**Problema:** el limitador y el bloqueo progresivo viven en memoria. Se reinician con el proceso y no funcionan con varias instancias.

**Recomendación:**

- Migrar a Redis/Upstash o a PostgreSQL con `rate-limiter-flexible`.
- Mantener el fallback en memoria solo para desarrollo.
- Aplicarlo a todas las mutaciones, no solo a facturas.

**Esfuerzo:** medio.

---

#### R-22 — `@auth/prisma-adapter` está instalado pero no se usa

**Severidad:** baja-media  
**Ubicación:** `package.json`, `src/lib/auth.ts`, `prisma/schema.prisma`.

**Problema:** el adapter está en dependencias, pero Auth.js usa JWT + Credentials. El modelo `User` tampoco tiene los campos que espera el adapter (`emailVerified`, `accounts`, `sessions`).

**Recomendación:**

- Eliminar la dependencia si se mantiene JWT.
- O migrar a sesiones de base de datos y añadir los modelos/campos del adapter.

**Esfuerzo:** bajo (eliminar) / alto (migrar).

---

#### R-23 — `trustHost` no está configurado

**Severidad:** media en despliegues self-hosted  
**Ubicación:** `src/lib/auth.ts`.

**Problema:** Auth.js puede lanzar `UntrustedHost` fuera de Vercel si no se configura `trustHost` o `AUTH_TRUST_HOST`.

**Recomendación:** configurar `trustHost` según entorno y documentarlo en `.env.example`/README.

**Esfuerzo:** bajo.

---

#### R-24 — Enumeración de usuarios por timing en login

**Severidad:** baja-media  
**Ubicación:** `src/lib/auth.ts:65-85`.

**Problema:** si el usuario no existe, no se ejecuta `bcrypt.compare`. La diferencia de tiempo puede permitir enumerar cuentas.

**Recomendación:** comparar siempre contra un hash dummy cuando el usuario no exista.

**Esfuerzo:** bajo.

---

#### R-25 — CSP duplicada y HSTS en desarrollo

**Severidad:** baja  
**Ubicación:** `next.config.js`, `src/proxy.ts`.

**Problema:** la CSP está definida en dos lugares. El nonce funciona (verificado), pero dos fuentes pueden derivar en políticas distintas. HSTS se envía también en desarrollo.

**Recomendación:**

- Dejar una sola fuente de verdad (preferiblemente `proxy.ts`).
- Enviar HSTS solo en producción.
- Añadir `Content-Security-Policy-Report-Only` y un endpoint de reportes para una migración segura.

**Esfuerzo:** bajo.

---

#### R-26 — `AUDITORIA.md` está desactualizado

**Severidad:** baja-media (documentación)  
**Estado:** resuelto (14-dic-2026). `AUDITORIA.md` conserva la evidencia histórica con un aviso de estado y un resumen de las correcciones; la fuente vigente es este documento.   
**Ubicación:** `AUDITORIA.md`.

**Problema:** el cuerpo dice que no hay proxy, rate limiting ni cabeceras, mientras el checklist los marca como implementados. También afirma que el rate limiting global y el límite de payload están completos, pero no es así (R-15).

**Recomendación:** actualizar el documento o moverlo a `docs/security.md` con fecha y estado real.

**Esfuerzo:** bajo.

---

### 4.5 UX y accesibilidad

#### R-27 — Uso de `confirm()` y `alert()`

**Ubicación:** `src/app/(dashboard)/clientes/page.tsx:64`, `pipeline/page.tsx:187,192`, `src/components/recordatorios/reminder-list.tsx:69`, `facturas/invoice-detail-dialog.tsx:80`, `cotizaciones/quote-detail-dialog.tsx:94`.

**Problema:** bloquean la UI, no son accesibles ni consistentes con los diálogos de Radix.

**Recomendación:** usar `AlertDialog` para confirmaciones y un sistema de toasts para errores.

**Esfuerzo:** bajo-medio.

---

#### R-28 — Botones icónicos sin `aria-label`

**Ubicación:** `src/app/(dashboard)/clientes/page.tsx:202-218`, formularios de ítems en cotizaciones/facturas.

**Problema:** los botones de editar/borrar solo tienen icono; los lectores de pantalla no tienen contexto.

**Recomendación:** añadir `aria-label` descriptivo (`Editar cliente X`, `Eliminar cliente X`).

**Esfuerzo:** bajo.

---

#### R-29 — Notificaciones sin tipo ni `aria-live`

**Ubicación:** `src/app/(dashboard)/clientes/page.tsx:94-104`.

**Problema:** el parámetro `type` se ignora y todas las notificaciones se pintan verdes. No hay `role="status"` ni `aria-live`. Además, el `setTimeout` puede actualizar estado después del desmontaje.

**Recomendación:** estilos por tipo, `role="status"`, limpieza de timers y un componente de toast reutilizable.

**Esfuerzo:** bajo.

---

#### R-30 — Sidebar no responsive

**Ubicación:** `src/components/sidebar.tsx:31`.

**Problema:** ancho fijo de 192 px y `h-screen`; en móvil reduce demasiado el área de contenido y no hay navegación colapsable.

**Recomendación:** drawer en móvil, colapso en desktop y estado activo con `pathname.startsWith`.

**Esfuerzo:** medio.

---

#### R-31 — Drag-and-drop HTML5 en lugar de dnd-kit

**Ubicación:** `src/app/(dashboard)/pipeline/page.tsx:108-127`.

**Problema:** el PRD indica `@dnd-kit`, pero la implementación usa drag-and-drop HTML5 nativo. No funciona en touch y no tiene alternativa por teclado. Tampoco hay actualización optimista: si el PATCH falla, la tarjeta vuelve sin explicación.

**Recomendación:** migrar a dnd-kit con `useOptimistic` y rollback; o añadir botones “mover a etapa” como alternativa accesible.

**Esfuerzo:** medio.

---

#### R-32 — Los formularios no muestran errores de API

**Ubicación:** `src/components/cotizaciones/quote-form.tsx:108-129`, `src/components/facturas/invoice-form.tsx:153-177`.

**Problema:** si la API falla, solo se hace `console.error`; el diálogo queda abierto sin explicar nada.

**Recomendación:** mostrar el mensaje de error en el formulario y mantener el estado de carga.

**Esfuerzo:** bajo.

---

#### R-33 — Locale y moneda inconsistentes

**Severidad:** baja-media
**Estado:** resuelto (15-dic-2026).
**Ubicación:** `src/lib/money.ts`, `src/lib/utils.ts`, `src/lib/email-templates.ts`, PDFs, reportes y formularios.

**Problema:** `formatCurrency` usaba `es-ES`/USD, varias pantallas usaban `es-MX` y `$`, y el producto habla de RUT/RUN/DNI chilenos. Los importes se formateaban de formas distintas.

**Resolución:**

- `src/lib/money.ts` es la fuente única: `CURRENCY = "CLP"`, `LOCALE = "es-CL"`, `formatCurrency` (sin decimales), `roundMoney` (half-up a peso entero), `calculateLineTotal` y `calculateTotals`.
- UI, PDFs, correos, gráficos de reportes y CSV usan el mismo formato; las fechas se unificaron a `es-CL`.
- El servidor recalcula líneas, subtotal, IVA y total con redondeo a pesos enteros; Zod exige `unitPrice`/`value` enteros y los formularios usan `step=1` en importes.
- Nueva prueba `src/lib/__tests__/money.test.ts` para formato, redondeo y totales.

**Esfuerzo:** bajo-medio.

---

#### R-34 — Falta de estados vacíos, skeletons y feedback de error

**Ubicación:** páginas del dashboard.

**Problema:** los estados de carga son textos “Cargando…” y los errores de red dejan listas vacías sin explicación.

**Recomendación:** skeletons, empty states con CTA y mensajes de error con reintento.

**Esfuerzo:** bajo-medio.

---

### 4.6 Calidad, CI y documentación

#### R-35 — El chequeo de cabeceras del CI probablemente falla

**Ubicación:** `.github/workflows/ci.yml`.

**Problema:** el workflow usa:

```bash
pnpm run start -- -p 3000
```

Ese `--` se pasa como argumento y Next lo interpreta como directorio del proyecto (`Invalid project directory ... -p`). El mismo patrón se reprodujo durante la revisión.

**Recomendación:** usar `pnpm exec next start -p 3000` o `pnpm start -p 3000`. Añadir un `wait-on`/healthcheck antes de `curl`.

**Esfuerzo:** bajo.

---

#### R-36 — Cobertura de ramas insuficiente en CI

**Ubicación:** `.github/workflows/ci.yml`.

**Problema:** solo corre en `main`, `master` y `fix/**`; no cubre `develop` ni `feature/**`. Los PR solo se validan contra `main`/`master`.

**Recomendación:** incluir `develop` y todas las ramas de feature, y ejecutar en todos los PR.

**Esfuerzo:** bajo.

---

#### R-37 — Pruebas automatizadas incompletas: E2E pendientes (urgente)

**Ubicación:** `e2e/`, `playwright.config.ts` y `.github/workflows/ci.yml`.
**Estado:** resuelto (15-dic-2026). Vitest cubre numeración, transiciones, facturas vencidas, rangos de reportes, CSV, validaciones, rate limiting, permisos de correo y lectura de cuerpos; se ejecuta en CI. Playwright ejecuta 7 pruebas E2E contra la aplicación real en modo producción con base de datos aislada, y `testsprite_tests/` fue eliminado.

**Problema (original):** no había tests unitarios, de integración ni E2E en CI. Los tests de TestSprite son de marzo, apuntan a `/contactos` y `/empresas` (rutas que ya no existen) y hablan de “módulo en desarrollo”.

**Recomendación:**

- Vitest para validaciones, numeración, máquina de estados y cálculos. ✅ hecho (55 pruebas).
- Playwright para auth, CRUD, cotizaciones, facturas y reportes. ✅ hecho (7 pruebas E2E y job de CI separado).
- Eliminar o regenerar `testsprite_tests/`. ✅ eliminado.

**E2E (Playwright) — alcance mínimo acordado y seams:**

1. **Aplicación real:** `webServer` inicia Next.js en modo producción contra una base de datos aislada de pruebas. En CI se usa PostgreSQL como servicio; localmente se exige `E2E_DATABASE_URL` explícita para evitar operar sobre la base principal.
2. **Login correcto y rechazo de credenciales inválidas:** seam público `/login` → sesión → `/`.
3. **CRUD de cliente:** seam público `/clientes`; crear, editar y eliminar mediante controles accesibles visibles.
4. **Cotización:** seam público `/cotizaciones`; crear, cambiar `BORRADOR → ENVIADA` y descargar un PDF válido.
5. **Facturación:** seam público `/facturas`; crear desde cotización sin duplicar impuesto (comprobando en API que persiste `subtotal`, `tax`, `taxRate` y `total`), crear una factura independiente, enviarla y comprobar `sentAt`.
6. **Reportes:** seam público `/reportes` + descarga; comprobar cabecera y contenido CSV.
7. **Localizadores:** `getByRole`/`getByLabel` (sin selectores CSS) y capturas, vídeo y trace en fallo.
8. **CI:** job separado con PostgreSQL real; el job actual de `pnpm test` se mantiene para unitarias. El transporte SMTP de E2E es simulado y solo se habilita con `E2E=true` y `EMAIL_TRANSPORT=mock`.

**Implementación (15-dic-2026):**

- `playwright.config.ts`: `webServer` arranca `next start` en modo producción, `E2E_DATABASE_URL` es obligatoria, un worker, y captura/vídeo/trace solo en fallo.
- `e2e/`: setup que aplica migraciones y crea usuario/cliente/deal/factura base; teardown que elimina el usuario E2E en cascada; 7 pruebas en `auth`, `clientes`, `cotizaciones`, `facturas` y `reportes`.
- `src/lib/e2e-mode.ts`, `src/lib/email.ts` y `src/lib/auth.ts`: SMTP simulado y omisión del rate limiting de login solo con `E2E=true` + `EMAIL_TRANSPORT=mock`.
- CI: job `e2e` separado con PostgreSQL 16, Chromium y subida de diagnósticos al fallar.
- Verificación: `pnpm run test:e2e` superó **7/7** pruebas contra el schema aislado `crm_e2e` en Neon; Vitest **55/55**, `tsc`, `lint` y `build` correctos.

**Por qué era urgente:** las unitarias no detectan botones rotos, redirecciones mal puestas ni fallos de integración API↔UI↔DB; los flujos de dinero (cotización → factura → envío) no tenían red de seguridad.

**Esfuerzo:** alto.

---

#### R-38 — Falta `packageManager` y `engines`

**Ubicación:** `package.json`, `.github/workflows/ci.yml`.

**Problema:** el CI usa pnpm 10 y el entorno local pnpm 12. No hay `packageManager` ni `engines`, así que la versión no está fijada.

**Recomendación:** añadir `"packageManager": "pnpm@12.x"` y `"engines": { "node": ">=22" }`, y usar Corepack en CI.

**Esfuerzo:** bajo.

---

#### R-39 — `@types/node` no coincide con el runtime

**Ubicación:** `package.json`.

**Problema:** `@types/node` está en `^26.6.6`, mientras el README recomienda Node 22. Esto permite usar APIs que no existen en producción.

**Recomendación:** alinear a `@types/node@^22` o subir el runtime a Node 26 de forma explícita.

**Esfuerzo:** bajo.

---

#### R-40 — `tsconfig.tsbuildinfo` está trackeado

**Ubicación:** `tsconfig.tsbuildinfo`, `.gitignore`.

**Problema:** es un artefacto de build y no debería estar en git.

**Recomendación:** añadir `*.tsbuildinfo` a `.gitignore` y eliminarlo del índice (`git rm --cached tsconfig.tsbuildinfo`).

**Esfuerzo:** bajo.

---

#### R-41 — El script de seed no es ejecutable tal como está

**Ubicación:** `package.json:11`, `README.md`.

**Problema:** el script usa `npx ts-node` sin tener `ts-node` instalado, y el README propone `node --env-file=.env prisma/seed.ts`, que no ejecuta TypeScript por sí solo.

**Recomendación:** añadir `tsx` como devDependency y usar `tsx prisma/seed.ts`. Documentar un único comando.

**Esfuerzo:** bajo.

---

#### R-42 — Dependencias y componentes sin uso

**Estado:** parcialmente resuelto (15-dic-2026). Se eliminaron `@auth/prisma-adapter`, `@tanstack/react-table`, `date-fns` y `@dnd-kit/sortable`; queda sin uso `@radix-ui/react-popover` (y `src/components/ui/popover.tsx`).

**Dependencias:** `@tanstack/react-table`, `@dnd-kit/core`, `@dnd-kit/sortable`, `@dnd-kit/utilities`, `@auth/prisma-adapter`, `date-fns`, `@radix-ui/react-toast`, `@radix-ui/react-popover`, `@radix-ui/react-dropdown-menu`, `@radix-ui/react-tabs`.

**Componentes UI sin uso:** `dropdown-menu.tsx`, `popover.tsx`, `tabs.tsx`, `toast` (no existe componente), entre otros.

**Recomendación:** eliminar lo que no se use o empezar a usarlo. Si se migra el Kanban a dnd-kit (R-31), conservar `@dnd-kit/*`.

**Esfuerzo:** bajo.

---

#### R-43 — `PRD.md` está desactualizado

**Ubicación:** `PRD.md:36-43`.  
**Estado:** resuelto (14-dic-2026; actualizado 15-dic-2026). `PRD.md` describe el modelo `Client` unificado, las vistas de detalle, dnd-kit, correo/PDF, los E2E con Playwright y las limitaciones actuales.

**Problema:** describe contactos y empresas separados, pero el código usa un `Client` unificado. También promete dnd-kit y vistas de detalle que no existen.

**Recomendación:** actualizar el PRD al modelo actual y marcar explícitamente lo que está pendiente.

**Esfuerzo:** bajo.

---

#### R-44 — Next 16 genera `AGENTS.md` automáticamente

**Ubicación:** raíz del proyecto, `next.config.js`.

**Problema:** al ejecutar `next dev`, Next 16 crea `AGENTS.md` como archivo no trackeado. Puede ensuciar el árbol en cada desarrollo.

**Recomendación:** decidir si se commitea (puede ser útil para agentes) o se desactiva con `agentRules: false` en `next.config.js`.

**Esfuerzo:** bajo.

---

#### R-45 — Falta observabilidad y healthcheck

**Ubicación:** proyecto en general.  
**Estado:** resuelto (14-dic-2026). Nuevo `GET /api/health` (comprueba la base de datos, devuelve 200/503), logger JSON en `src/lib/logger.ts` y `src/instrumentation.ts` para errores no controlados.

**Problema:** solo hay `console.error`, sin request ID, sin healthcheck y sin captura centralizada de errores.

**Recomendación:** añadir `/api/health`, logs estructurados y, opcionalmente, Sentry.

**Esfuerzo:** bajo-medio.

---

## 5. Inventario del proyecto

### 5.1 Stack y versiones principales

| Paquete | Versión |
|---|---|
| next | 16.4.6 |
| react / react-dom | 19.3.1 |
| next-auth | 5.0.0-beta.32 |
| @prisma/client / prisma | 6.19.3 |
| typescript | 5.9.3 |
| eslint | 9.39.5 |
| eslint-config-next | 16.4.6 |
| tailwindcss | 3.4.19 |
| zod | 3.25.76 |
| recharts | 2.15.4 |
| @react-pdf/renderer | 4.9.0 |
| @dnd-kit/core / utilities | 6.3.1 / 3.2.2 |
| @playwright/test | 1.66.0 |
| vitest | 5.1.2 |
| tsx | 4.23.15 |
| nodemailer | 10.6.6 |
| bcryptjs | 2.4.3 |

### 5.2 Estructura relevante

```
prisma/
  schema.prisma
  seed.ts
  migrations/
e2e/
  *.spec.ts, global-setup.ts, global-teardown.ts, helpers.ts, test-data.ts
playwright.config.ts
src/
  app/
    (auth)/login, registro, recuperar, restablecer, verificar-email
    (dashboard)/clientes, cotizaciones, facturas, pipeline, reportes, productos, correos, page.tsx
    api/
      auth/[...nextauth], auth/{solicitar-reset,restablecer,verificar-email}
      clientes, deals, cotizaciones, facturas, productos
      interacciones, recordatorios
      email/{enviar,test}, reportes/{conversion,revenue,stages,export}
      registro, health
  components/
    clientes, cotizaciones, facturas, interacciones, recordatorios, reportes, dashboard, pipeline, productos, correos
    ui/*
  lib/
    auth.ts, prisma.ts, dashboard-data.ts, rate-limit.ts, utils.ts, pdf.tsx, email.ts
    data/*, http/{request,same-origin}.ts, invoices/, products/, quotes/, reports/, validations/
    __tests__
  proxy.ts
```

### 5.3 API routes existentes

- `POST /api/registro`
- `GET/POST /api/auth/[...nextauth]`, `/api/auth/solicitar-reset`, `/api/auth/restablecer`, `/api/auth/verificar-email`
- `GET/POST /api/clientes`, `GET/PUT/DELETE /api/clientes/[id]`
- `GET/POST /api/deals`, `GET/PATCH/DELETE /api/deals/[id]`
- `GET/POST /api/cotizaciones`, `GET/PUT/PATCH/DELETE /api/cotizaciones/[id]`, `POST /api/cotizaciones/[id]/enviar`, `GET /api/cotizaciones/[id]/pdf`
- `GET/POST /api/facturas`, `GET/PATCH/DELETE /api/facturas/[id]`, `POST /api/facturas/[id]/enviar`, `GET /api/facturas/[id]/pdf`
- `GET/POST /api/interacciones`, `DELETE /api/interacciones/[id]`
- `GET/POST /api/recordatorios`, `PATCH/DELETE /api/recordatorios/[id]`
- `GET/POST /api/productos`, `GET/PUT/DELETE /api/productos/[id]`, `GET /api/productos/siguiente-codigo`
- `POST /api/email/enviar`, `POST /api/email/test`
- `GET /api/reportes/revenue`, `/api/reportes/conversion`, `/api/reportes/stages`, `/api/reportes/export`
- `GET /api/health`

### 5.4 Componentes inicialmente huérfanos (ya conectados)

- `src/components/interacciones/interaction-form.tsx`
- `src/components/interacciones/interaction-list.tsx`
- `src/components/recordatorios/reminder-form.tsx`
- `src/components/recordatorios/reminder-list.tsx`

Estaban sin uso en la revisión inicial; hoy se renderizan en `/pipeline/[id]` y en `/clientes/[id]`.

### 5.5 Archivos que no existían en la revisión inicial

Resueltos posteriormente:

- `prisma/migrations/` (3 migraciones versionadas).
- `src/app/**/loading.tsx`, `error.tsx` y `not-found.tsx`.
- Tests unitarios con Vitest (55 pruebas) y E2E con Playwright (7 pruebas).
- `tsconfig.tsbuildinfo` fuera del índice de git.

Siguen sin existir:

- `Dockerfile`
- `docker-compose.yml`
- `.nvmrc`

### 5.6 Documentación existente

- `README.md`: actualizado a Next 16, modelo de clientes unificado, pruebas Vitest/E2E, SMTP simulado y CI.
- `PRD.md`: actualizado al modelo real, Fase 4 y E2E con Playwright.
- `AUDITORIA.md`: marcada como evidencia histórica con nota de estado.
- `SEND_EMAIL.md`: implementado en la Fase 2 (SMTP, PDFs adjuntos, compositor y registro de interacciones).
- `testsprite_tests/`: eliminado al cerrar R-37; la suite E2E vigente vive en `e2e/`.

---

## 6. Discrepancias entre documentación y código

Las discrepancias detectadas en la revisión inicial quedaron corregidas:

| Documento | Discrepancia inicial | Estado actual |
|---|---|---|
| `README.md` | Rate limiting global y payload máximo de 1 MB en todas las rutas | Hardening aplicado y README actualizado con Vitest/E2E y CI |
| `AUDITORIA.md` | Rate limiting global, proxy, cabeceras y límites completados | Marcada como histórica; `REVISION.md` es la fuente vigente |
| `PRD.md` | Contactos y empresas separados; dnd-kit; vistas de detalle | Actualizado: `Client` unificado, dnd-kit, vistas de detalle, productos y E2E |
| `SEND_EMAIL.md` | Plan de correo | Implementado en la Fase 2 y cubierto por pruebas/E2E |
| `testsprite_tests/` | Rutas `/contactos`, `/empresas`, módulos en desarrollo | Eliminado; suite vigente en `e2e/` |
| Plan de tests | Filtros de fecha y exportación en reportes | Implementados en UI/API y cubiertos por E2E |

---

## 7. Roadmap sugerido

### Fase 0 — Bloqueantes (prioridad máxima)

> **Estado:** completada (11-dic-2026). Implementación en la rama `develop`.

- [x] Corregir numeración multi-tenant de cotizaciones y facturas (R-01).
- [x] Corregir doble impuesto al facturar desde cotización (R-02).
- [x] Añadir columna `NEGOCIACION` al Kanban (R-03).
- [x] Generar migración inicial de Prisma (R-04).
- [x] Corregir transiciones de estado de cotización (R-05).
- [x] Añadir advertencia/soft delete al borrar deals con documentos (R-06).
- [x] Arreglar CI (`next start`), ramas y `packageManager` (R-35, R-36, R-38).
- [x] Quitar `tsconfig.tsbuildinfo` del índice (R-40).
- [x] Arreglar script de seed y hacerlo idempotente (R-12, R-41).

**Notas de implementación:**

- Numeración: nueva tabla `document_sequences` (usuario + tipo + año) con incremento atómico; `userId` y `@@unique([userId, quoteNumber])` / `@@unique([userId, invoiceNumber])` en `Quote`/`Invoice`. Soporta más de 999 documentos.
- Impuesto: `taxRate` persistido en `Quote` e `Invoice`; al facturar desde una cotización se usa la tasa de la cotización y el formulario copia los ítems, no el total.
- Transiciones: centralizadas en `src/lib/quotes/transitions.ts`; no retroceden etapas ni pisan deals cerrados.
- Borrado: `GET /api/deals` devuelve `_count` de cotizaciones/facturas y el diálogo exige confirmación explícita cuando existen documentos.
- Migración inicial en `prisma/migrations/20261211000000_init`. Si la base ya existía sin historial, ejecutar `prisma migrate resolve --applied 20261211000000_init` antes de `migrate deploy`.
- Seed: `pnpm run seed` (tsx), IDs fijos y `upsert`, limpieza limitada al usuario del seed.
- Verificación con base de datos real: `prisma migrate deploy` se aplicó correctamente a través del setup E2E en el schema aislado `crm_e2e`; `pnpm run seed` queda como verificación manual opcional en desarrollo.

### Fase 1 — Producto y arquitectura

> **Estado:** completada (11-dic-2026). Implementación en la rama `develop`.

- [x] Vista de detalle de deal con interacciones y recordatorios (R-14, R-17).
- [x] Server Components/Server Actions para lecturas (R-13).
- [x] Paginación y búsqueda en servidor (R-09).
- [x] `loading.tsx`, `error.tsx`, empty states y skeletons (R-13, R-34).
- [x] Reemplazar `confirm`/`alert` y mejorar accesibilidad (R-27, R-28, R-29).
- [x] Sidebar responsive (R-30).
- [x] Migrar el Kanban a dnd-kit con optimistic UI (R-31).

**Notas de implementación:**

- **DTOs y capa de datos (`src/types/crm.ts`, `src/lib/data/`):** serialización uniforme de `Decimal` a `number` y `Date` a ISO string en `src/lib/data/serializers.ts` (R-16), más módulos `clients`, `deals`, `quotes`, `invoices`, `interactions` y `reminders` con paginación por cursor (`limit`/`cursor`) y búsqueda/filtros en servidor (R-09).
- **APIs paginadas y detalle de deal:** `GET /api/clientes`, `/api/deals`, `/api/cotizaciones`, `/api/facturas`, `/api/interacciones` y `/api/recordatorios` devuelven `{ items, nextCursor, total }`; `GET /api/deals` solo incluye el resumen de la última cotización (sin `items`), y se añadió `GET /api/deals/[id]`.
- **Server Components:** migradas las lecturas iniciales de `/clientes`, `/pipeline`, `/cotizaciones`, `/facturas` y `/reportes` a Server Components con filtros/búsqueda/paginación por URL (`searchParams`) y `router.refresh()` tras mutaciones (R-13).
- **Vistas de detalle (R-14, R-17):** nuevas rutas `/pipeline/[id]` (pestañas Información, Interacciones, Recordatorios, Cotizaciones y Facturas conectando `InteractionForm`, `InteractionList`, `ReminderForm` y `ReminderList`) y `/clientes/[id]` (vista 360° con oportunidades, interacciones, cotizaciones y facturas). Añadidos `description` y `expectedCloseDate` en `DealFormDialog`, y enlaces directos desde el dashboard (`RecentActivities`, `PendingReminders`).
- **Kanban `@dnd-kit` con optimistic UI (R-31):** migrado `PipelineBoard` a `@dnd-kit/core` (`PointerSensor`, `TouchSensor`, `KeyboardSensor`, `DragOverlay`), menú accesible "Mover a etapa" como alternativa por teclado/táctil, y actualización optimista con rollback automático y toast de error si falla `PATCH /api/deals/[id]`.
- **Accesibilidad, feedback y errores (R-27, R-28, R-29, R-32, R-18):** eliminados todos los `confirm()`/`alert()` mediante `ConfirmDialog` (`role="alertdialog"`) y `ToastProvider` (`@radix-ui/react-toast` con `role="status"`/`role="alert"` y `aria-live`), añadidos `aria-label` descriptivos en botones icónicos, manejo de errores en formularios (`QuoteForm`, `InvoiceForm`, `InteractionForm`, `ReminderForm`, `DealFormDialog`) y carga dinámica de `@react-pdf/renderer` al exportar PDF.
- **Sidebar y estados de carga (R-30, R-34):** `Sidebar` con drawer móvil, colapso en desktop y estado activo con `startsWith`; añadidos `loading.tsx` en `(dashboard)` y subrutas, `error.tsx`, `not-found.tsx`, `Skeleton` y `EmptyState`.
- **Verificación:** `pnpm exec tsc --noEmit`, `pnpm run lint` y `pnpm run build` correctos; la verificación funcional con PostgreSQL real se completó con la suite E2E contra el schema aislado `crm_e2e`.

### Fase 2 — Negocio

> **Estado:** completada (13-dic-2026). Implementación en la rama `develop`.

- [x] Envío de correos según `SEND_EMAIL.md`.
- [x] PDF de factura y envío.
- [x] Facturas vencidas automáticas (R-10).
- [x] Reportes con filtros de fecha y exportación CSV.
- [x] Verificación de email y reset de contraseña (R-19, R-20).

**Notas de implementación:**

- Correo: `src/lib/email.ts` (transporter SMTP perezoso, errores traducidos, `canSendFromAccount`), plantillas HTML/texto en `src/lib/email-templates.ts`, validaciones en `src/lib/validations/email.ts`. Endpoints `/api/email/test`, `/api/email/enviar`, `/api/cotizaciones/[id]/enviar` y `/api/facturas/[id]/enviar`, con rate limits de 5/10/20 por hora y registro de cada envío como `Interaction` `EMAIL`. Página `/correos` y acción rápida desde Clientes.
- PDF: `src/components/facturas/invoice-pdf.tsx` y `src/lib/pdf.tsx` (render en servidor con `runtime = "nodejs"`). Descarga vía `/api/facturas/[id]/pdf` y `/api/cotizaciones/[id]/pdf`; el envío adjunta el PDF.
- Vencidas: `src/lib/invoices/status.ts` sincroniza `PENDIENTE → VENCIDA` al listar/leer facturas o el detalle de un deal. La creación queda restringida a `PENDIENTE`; los cambios de estado pasan por `PATCH`.
- Reportes: filtros `from`/`to` en la página y en las rutas de métricas; exportación CSV de deals y facturas con BOM, escape y protección contra fórmulas.
- Cuentas: modelos `VerificationToken` (hash SHA-256, caducidad, un solo uso), `User.emailVerified`, `User.tokenVersion` e `Invoice.sentAt`. Flujos `/verificar-email`, `/recuperar` y `/restablecer`; el reset incrementa `tokenVersion` y el callback `jwt` revalida cada 5 minutos para revocar sesiones.
- Migración: `20261213000000_fase2_email_auth`.

### Fase 3 — Robustez

> **Estado:** completada (15-dic-2026), incluidos los E2E con Playwright.

- [x] Redis/Upstash para rate limiting (R-21).
- [x] Revocación de sesiones JWT (R-20).
- [x] Tests unitarios en CI (R-37).
- [x] **E2E con Playwright (R-37).**
- [x] Observabilidad y healthcheck (R-45).
- [x] Limpieza de dependencias y documentación (R-42, R-43, R-26).

**Notas de implementación:**

- **Rate limiting (R-21):** `src/lib/rate-limit.ts` mantiene la ventana deslizante en memoria y añade un backend Redis/Upstash por API REST. El bloqueo progresivo también es distribuido y las operaciones usan scripts Lua atómicos; si Redis no está configurado o falla, se registra un aviso y se usa memoria. Variables en `.env.example`.
- **Sesiones (R-20):** ya implementado en la Fase 2 con `User.tokenVersion` y revalidación cada 5 minutos en el callback `jwt`.
- **Pruebas (R-37):** Vitest (`vitest.config.mts`, `pnpm test`) con **55 pruebas** en `src/lib/__tests__/` y un stub para `server-only`; Playwright con **7 pruebas E2E** en `e2e/` (login válido/inválido, CRUD de cliente, cotización → estado ENVIADA → PDF, facturación desde cotización sin duplicar impuesto con comprobación en API, factura independiente → envío → `sentAt` y exportación CSV de deals/facturas). La app arranca en modo producción con `E2E_DATABASE_URL` obligatoria y aislada, SMTP simulado solo bajo `E2E=true` + `EMAIL_TRANSPORT=mock`, `workers: 1` y diagnósticos en fallo. CI mantiene el job de Vitest y añade un job `e2e` separado con PostgreSQL 16. `testsprite_tests/` fue eliminado. Verificado con **7/7** E2E contra el schema `crm_e2e` en Neon.
- **Observabilidad (R-45):** `GET /api/health` con comprobación de base de datos, logger JSON (`LOG_LEVEL`) y `src/instrumentation.ts` para `onRequestError`.
- **Limpieza (R-42, R-43, R-26):** eliminadas dependencias sin uso, PRD actualizado al modelo real y `AUDITORIA.md` marcada como histórica.

### Fase 4 — Catálogo de productos (completada)

> **Estado:** completada (14-dic-2026), con los E2E de Playwright cerrados el 15-dic-2026 (R-37).

- [x] Modelo `Product` en `prisma/schema.prisma` (`code` único por usuario, `name`, `description`, `unitPrice` neto, `taxRate` de referencia, `active`).
- [x] Validación Zod (`src/lib/validations/product.ts`), capa de datos (`src/lib/data/products.ts`) y `ProductDTO`.
- [x] API `GET/POST /api/productos`, `GET/PUT/DELETE /api/productos/[id]` y `GET /api/productos/siguiente-codigo`, con el mismo hardening que el resto (`auth`, `isSameOrigin`, `readJsonBody`, `mutationLimiter`, `no-store`).
- [x] Página `/productos` con búsqueda, paginación, crear/editar, archivar/reactivar y filtro de archivados; entrada en el sidebar.
- [x] Integración en `QuoteForm`: selector por línea, "Agregar desde catálogo" y aviso de IVA mixto.
- [x] Migración aditiva `20261214000000_fase4_products`.
- [x] Pruebas de validación de producto, conversión de precios y generación del código sugerido.
- [x] Actualizados `PRD.md`, `README.md` y este documento al cerrar la fase.

**Decisiones y comportamiento implementado:**

- **Sin stock:** no hay cantidades, almacenes, movimientos ni unidades de medida.
- **Código obligatorio y único por usuario:** el formulario sugiere `PROD-001`, `PROD-002`…; si llega vacío al servidor, se genera el siguiente código disponible. La unicidad la garantiza `@@unique([userId, code])`.
- **Precio neto + IVA de referencia:** el formulario permite introducir precio neto o con IVA; en base de datos solo se guarda el neto y la tasa, y el bruto se deriva.
- **Archivar en lugar de borrar:** `DELETE` cambia `active` a `false`; `PUT` con `active: true` reactiva el producto. El historial conserva el registro.
- **IVA global en la cotización:** el `taxRate` del producto solo sugiere el IVA al añadir la primera línea; si se mezclan tasas, se aplica el IVA global y la UI avisa. No cambia el cálculo de totales, PDFs ni facturas.
- **Snapshot en los ítems:** `items` (JSON) admite `productId` opcional, pero nombre y precio se copian y siguen siendo editables. El servidor comprueba que los productos referenciados pertenezcan al usuario.
- **Aislamiento:** listado, detalle, edición, archivado y reactivación se limitan por `userId`; los productos archivados no aparecen en los selectores.

**Fuera de alcance:** stock, almacenes, categorías, unidades de medida, imágenes, importación CSV, historial de precios y monedas múltiples.

### Ajuste transversal — Moneda CLP (15-dic-2026)

> **Estado:** completado. Cierra R-33.

- Moneda única **peso chileno (CLP)**, sin decimales, centralizada en `src/lib/money.ts`.
- `formatCurrency` se reutiliza en UI, PDFs, correos, gráficos y CSV; `formatCurrency` de `src/lib/utils.ts` se mantiene como reexport para no romper imports.
- `roundMoney` redondea a peso entero (half-up) y `calculateTotals` redondea cada línea y el IVA antes de sumar, tanto en cotizaciones como en facturas.
- Validación Zod con importes enteros (`unitPrice`, `total`, `value`) y formularios con `step=1`.
- **IVA por defecto unificado al 19%** (IVA chileno) en validaciones, formularios, API, schema Prisma y seed. La migración `20261215000000_iva_19` actualiza el valor por defecto de `quotes`, `invoices` y `products`, y pasa al 19% los productos de referencia que estaban al 16%; los documentos históricos conservan su tasa.
- Fechas unificadas a `es-CL` en UI, PDFs, dashboard y reportes.
- Prueba unitaria `money.test.ts` (formato, redondeo y totales) y E2E actualizados a `formatClp`.

---

## 8. Anexo — Evidencias y comandos útiles

### Verificación de CSP/nonce

Se arrancó `next dev` y se comparó, en la **misma petición**, el nonce del header `Content-Security-Policy` con el nonce de los `<script>`:

```bash
curl -s -D /tmp/opencode/hdr.txt -o /tmp/opencode/body.html http://127.0.0.1:3101/login
grep -i '^content-security-policy' /tmp/opencode/hdr.txt
grep -o 'nonce="[^"]*"' /tmp/opencode/body.html | sort -u
```

Resultado: ambos nonces coincidieron. El mecanismo funciona.

### Comprobación de migraciones

```bash
ls prisma/
# schema.prisma  seed.ts
```

No existe `prisma/migrations`.

### Comprobación de archivos trackeados

```bash
git ls-files tsconfig.tsbuildinfo
# tsconfig.tsbuildinfo
```

### Comprobación de dependencias sin uso

```bash
grep -rl "@tanstack/react-table" src
grep -rl "@dnd-kit" src
grep -rl "date-fns" src
grep -rl "@auth/prisma-adapter" src
```

Sin resultados en todos los casos.

### Reproducción del problema de numeración

Con dos usuarios en la misma base:

1. Usuario A crea una cotización → `COT-2026-001`.
2. Usuario B crea una cotización → calcula `COT-2026-001`, detecta colisión, repite 10 veces y devuelve 500.

Un test de integración con dos usuarios debería cubrir este caso.

---

> **Conclusión:** el proyecto está por encima de la media en hardening y estructura, pero necesita cerrar los bloqueantes de numeración, impuestos y Kanban antes de agregar nuevas funcionalidades. La deuda más importante después de eso es la capa de datos (migraciones, índices, paginación) y la experiencia de detalle del deal, que es donde se concentran las funciones ya implementadas pero inaccesibles.