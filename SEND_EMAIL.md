# Plan: envío de correos con Gmail desde el CRM

> Estado: **implementado en la Fase 2 (13-dic-2026)**
> Fecha: 2026-11-26
> Alcance: envío de cotizaciones y facturas en PDF, compositor de correos manuales y registro de envíos como interacciones.
> Evolución posterior: configuración de correo por workspace en [`WORKSPACE_EMAIL.md`](WORKSPACE_EMAIL.md) (propuesta, pendiente de implementación).

---

## 1. Objetivo

Permitir que el CRM envíe correos reales desde una cuenta personal de Gmail, sin depender de un proveedor transaccional ni de un dominio propio.

Casos de uso:

1. **Enviar una cotización** al cliente con el PDF adjunto.
2. **Enviar una factura** al cliente con el PDF adjunto.
3. **Enviar un correo manual** (destinatario, asunto y mensaje) desde el CRM.
4. **Registrar cada envío** como una `Interaction` de tipo `EMAIL`.

---

## 2. Decisiones tomadas

| Tema | Decisión |
|---|---|
| Autenticación | SMTP de Gmail con **contraseña de aplicación** + Nodemailer |
| Remitente | La cuenta personal `GMAIL_USER` |
| Quién puede enviar | **Solo el usuario cuyo email coincide con `GMAIL_USER`** |
| Compositor manual | Página `/correos` **y** acción rápida en la tabla de Clientes |
| Envío de cotización | Actualiza estado a `ENVIADA`, guarda `sentAt`, avanza el deal y registra interacción |
| Envío de factura | No cambia el estado; guarda `sentAt` y registra interacción |
| Reenvío de cotización | Permitido en estado `ENVIADA` |
| Adjuntos manuales | No se permiten; solo texto (reduce abuso) |

### Por qué SMTP y no OAuth2

- No requiere proyecto en Google Cloud ni pantalla de consentimiento.
- La contraseña de aplicación es revocable y no expone la contraseña real.
- Gmail ya configura SPF/DKIM para su propio dominio, por lo que la entrega es buena.
- Para el volumen de un CRM personal es más que suficiente.

**Alternativa** si la cuenta bloquea contraseñas de aplicación (Workspace o Protección Avanzada): Gmail API con OAuth2 (`googleapis`, scope `gmail.send`) y un refresh token.

---

## 3. Requisitos previos (lado del usuario)

1. Activar **verificación en 2 pasos** en la Cuenta de Google.
2. Entrar en `Seguridad → Contraseñas de aplicaciones`.
3. Crear una contraseña llamada `CRM Freelancer`.
4. Copiar los 16 caracteres (sin espacios) en `.env`.

```env
GMAIL_USER="tu@gmail.com"
GMAIL_APP_PASSWORD="abcdefghijklmnop"
EMAIL_FROM_NAME="Tu Nombre"
# Opcional: lista separada por comas. Si no se define, solo GMAIL_USER puede enviar.
EMAIL_ALLOWED_USERS="tu@gmail.com"
```

> `.env*` ya está en `.gitignore`, así que las credenciales no se subirán al repositorio.
> `.env.example` solo llevará placeholders.

### Límites y advertencias de Gmail

- Cuenta gratuita: ~500 destinatarios/día.
- Workspace: ~2000 destinatarios/día.
- No sirve para campañas masivas.
- El destinatario verá la dirección personal `@gmail.com`. Para usar un correo de dominio propio hay que configurar "Enviar como" en Gmail (o usar Workspace).
- El primer envío desde una IP nueva puede requerir confirmar una alerta de seguridad en el navegador.
- Algunos hostings bloquean SMTP saliente (puertos 465/587). Si ocurre, migrar a Gmail API.

---

## 4. Arquitectura propuesta

```
Cliente (UI)
  ├─ QuoteDetailDialog ──► POST /api/cotizaciones/[id]/enviar
  ├─ InvoiceDetailDialog ─► POST /api/facturas/[id]/enviar
  ├─ /correos ────────────► POST /api/email/enviar
  └─ Clientes (acción) ───► POST /api/email/enviar
                                 │
                                 ▼
                        src/lib/email.ts (server-only)
                                 │
                    ┌────────────┴────────────┐
                    ▼                         ▼
            src/lib/email-templates.ts   src/lib/pdf.tsx
                    │                         │
                    ▼                         ▼
              Nodemailer SMTP          @react-pdf/renderer
                    │                         │
                    └────────────┬────────────┘
                                 ▼
                     Gmail (smtp.gmail.com:465)
```

---

## 5. Archivos nuevos

| Archivo | Responsabilidad |
|---|---|
| `src/lib/email.ts` | Transporter SMTP perezoso, `sendEmail`, `verifyEmailConnection`, `isEmailConfigured`, `canSendFromAccount`, traducción de errores |
| `src/lib/email-templates.ts` | Layout HTML + texto, escapado de datos, plantillas de cotización, factura, manual y prueba |
| `src/lib/validations/email.ts` | Esquemas Zod para envío manual y de documentos |
| `src/lib/pdf.tsx` | Helpers `renderQuotePdf` y `renderInvoicePdf` con `renderToBuffer` |
| `src/components/facturas/invoice-pdf.tsx` | Documento PDF de factura (hoy no existe) |
| `src/components/correos/email-composer.tsx` | Diálogo reutilizable de envío (destinatario, asunto, mensaje) |
| `src/app/(dashboard)/correos/page.tsx` | Página de correos: compositor + historial de envíos |
| `src/app/api/email/test/route.ts` | Prueba de credenciales |
| `src/app/api/email/enviar/route.ts` | Envío manual + `Interaction` |
| `src/app/api/cotizaciones/[id]/enviar/route.ts` | PDF + envío + transición de estados |
| `src/app/api/facturas/[id]/enviar/route.ts` | PDF + envío + `sentAt` |

## 6. Archivos modificados

| Archivo | Cambio |
|---|---|
| `package.json` | Añadir `nodemailer` y `@types/nodemailer` (si hace falta) |
| `.env.example` | Variables `GMAIL_USER`, `GMAIL_APP_PASSWORD`, `EMAIL_FROM_NAME`, `EMAIL_ALLOWED_USERS` |
| `prisma/schema.prisma` | `Invoice.sentAt DateTime?` + migración |
| `src/components/sidebar.tsx` | Ítem "Correos" con icono `Mail` |
| `src/components/cotizaciones/quote-detail-dialog.tsx` | Botón "Enviar por correo" + diálogo |
| `src/components/facturas/invoice-detail-dialog.tsx` | "Enviar por correo" + "Descargar PDF" |
| `src/app/(dashboard)/clientes/page.tsx` | Acción rápida "Enviar correo" por fila |
| `src/app/api/cotizaciones/route.ts` y `[id]/route.ts` | Incluir `email` del cliente en el select |
| `src/app/api/facturas/route.ts` y `[id]/route.ts` | Incluir `email` del cliente en el select |
| `README.md` | Sección de configuración y troubleshooting de Gmail |

---

## 7. Detalle de implementación

### 7.1 Núcleo de correo (`src/lib/email.ts`)

- `import "server-only"`.
- Transporter creado de forma perezosa (no en el import) con:
  - `host: "smtp.gmail.com"`, `port: 465`, `secure: true`
  - `auth: { user: GMAIL_USER, pass: GMAIL_APP_PASSWORD }`
  - `connectionTimeout`, `greetingTimeout`, `socketTimeout` (~10 s)
  - `pool: false` para evitar conexiones colgadas en serverless
- `sendEmail({ to, subject, text, html, attachments, replyTo })` devuelve `messageId`.
- `verifyEmailConnection()` para el endpoint de prueba.
- `canSendFromAccount(email)`:
  - Si `EMAIL_ALLOWED_USERS` está definido, compara contra la lista.
  - Si no, exige que coincida con `GMAIL_USER`.
- Traducción de errores:
  - `EAUTH` / `535` → "Credenciales de Gmail inválidas. Revisa la contraseña de aplicación."
  - `ECONNECTION` / `ETIMEDOUT` → "No se pudo conectar con Gmail."
  - Resto → mensaje genérico, detalle solo en logs del servidor.
- Nunca registrar el cuerpo del correo ni las credenciales.

### 7.2 Plantillas (`src/lib/email-templates.ts`)

- Layout común con estilos inline (compatible con clientes de correo).
- Versión `text` además de `html`.
- Escapado de HTML para nombres, asunto, mensaje y notas.
- Plantillas:
  - `renderQuoteEmail({ clientName, quoteNumber, total, validUntil, message, senderName })`
  - `renderInvoiceEmail({ clientName, invoiceNumber, total, dueDate, message, senderName })`
  - `renderManualEmail({ message, senderName })`
  - `renderTestEmail()`
- Asuntos por defecto:
  - `Cotización COT-2026-001 — <título del deal>`
  - `Factura FAC-2026-001 — <título del deal>`

### 7.3 Validaciones (`src/lib/validations/email.ts`)

- `to`: email válido, máx. 254.
- `subject`: 1–200, sin `\r` ni `\n` (evita inyección de cabeceras).
- `message`: máx. 5000.
- `clientId` / `dealId`: UUID opcional o `"none"`.
- Para documentos, `to`, `subject` y `message` son opcionales (se derivan del cliente y la plantilla).

### 7.4 PDF en servidor (`src/lib/pdf.tsx`)

- `renderToBuffer` de `@react-pdf/renderer`.
- Reutiliza `QuotePdf` existente (no usa APIs de navegador).
- Nuevo `InvoicePdf` con el mismo estilo visual: encabezado, número, cliente, fechas, ítems, subtotales, total y notas.
- Las rutas que generan PDF usan `export const runtime = "nodejs"`.
- Si Next falla al empaquetar, añadir en `next.config.js`:
  ```js
  serverExternalPackages: ["@react-pdf/renderer"]
  ```

### 7.5 `POST /api/email/test`

- Requiere sesión y `canSendFromAccount(session.user.email)`.
- `isSameOrigin`, `readJsonBody` y rate limit (5/hora).
- Envía un correo de prueba a la propia cuenta.
- Devuelve `{ ok: true, messageId }` o un error traducido.

### 7.6 `POST /api/email/enviar` (manual)

- Sesión + `canSendFromAccount` + `isSameOrigin` + rate limit (10/hora).
- Valida con Zod.
- Verifica que `clientId`/`dealId` pertenezcan al usuario.
- Envía el correo y crea `Interaction` tipo `EMAIL` con asunto y mensaje.
- Devuelve la interacción creada.

### 7.7 `POST /api/cotizaciones/[id]/enviar`

1. Sesión, `isSameOrigin`, propiedad (`deal.userId`).
2. Cargar cotización + deal + cliente (incluyendo `client.email`).
3. Estados permitidos: `BORRADOR` y `ENVIADA` (reenvío). `ACEPTADA`/`RECHAZADA` → 409.
4. Destinatario: `to` del body o `client.email`. Si no hay, 400 con mensaje claro.
5. Generar PDF en servidor.
6. Enviar con adjunto `<quoteNumber>.pdf`.
7. Transacción tras envío exitoso:
   - `quote.status = ENVIADA`, `quote.sentAt = now`.
   - `deal.stage = PROPUESTA_ENVIADA` **solo si** la etapa actual es `PROSPECTO` o `CONTACTADO` (no retroceder negociaciones).
   - Crear `Interaction` `EMAIL` con `clientId`, `dealId`, asunto y mensaje.
8. Devolver cotización actualizada + `messageId`.

> El correo se envía antes de la transacción porque el envío no se puede revertir. Si la transacción falla, se registra el error y el correo ya habrá salido; la UI mostrará un aviso.

### 7.8 `POST /api/facturas/[id]/enviar`

- Mismo patrón que cotizaciones.
- Bloqueado si la factura está `CANCELADA`.
- No cambia el estado de la factura.
- Guarda `sentAt` y crea la `Interaction`.

### 7.9 UI

**Cotizaciones** (`quote-detail-dialog.tsx`)
- Botón "Enviar por correo" (icono `Mail`) visible en `BORRADOR` y `ENVIADA`.
- Diálogo con destinatario precargado, asunto y mensaje editables.
- Al confirmar: estado de carga, toast/banner de éxito o error, refresco de la lista.
- Se mantiene "Marcar como Enviada" como opción manual para clientes sin email.

**Facturas** (`invoice-detail-dialog.tsx`)
- Botones "Enviar por correo" y "Descargar PDF".
- Muestra "Enviada el …" cuando `sentAt` existe.

**Página `/correos`**
- Formulario: selector de cliente (rellena el email) o dirección libre, asunto, mensaje.
- Asociación opcional a cliente y deal.
- Lista de últimos correos enviados leyendo `GET /api/interacciones` filtrado por `EMAIL`.
- Notificaciones con el patrón de banner inline existente (no se añade infraestructura nueva de toasts).

**Clientes**
- Icono `Mail` por fila que abre el compositor con el cliente y su email precargados.

### 7.10 Seguridad y límites

- Credenciales solo en servidor (`server-only`).
- `canSendFromAccount` en **todos** los endpoints de envío.
- `isSameOrigin` + sesión + verificación de propiedad en cada ruta.
- Límite de payload de 1 MB con `readJsonBody`.
- Rate limits:
  - Prueba: 5/hora.
  - Manual: 10/hora.
  - Documentos: 20/hora.
- El limitador actual es en memoria; en multi-instancia habría que migrar a Redis/Upstash (ya documentado en `src/lib/rate-limit.ts`).
- Asunto sin saltos de línea para evitar inyección de cabeceras.
- No se registran cuerpos de correo ni credenciales en logs.

---

## 8. Orden de trabajo (commits sugeridos)

1. `chore(email): añadir nodemailer y variables de entorno`
2. `feat(email): núcleo SMTP y endpoint de prueba`
3. `feat(pdf): renderizado de PDFs en servidor y PDF de factura`
4. `feat(cotizaciones): envío por correo con actualización de estados`
5. `feat(facturas): envío por correo y campo sentAt`
6. `feat(correos): página de compositor e historial`
7. `feat(clientes): acción rápida de envío`
8. `docs(email): configuración de Gmail y troubleshooting`

---

## 9. Verificación

### Automática
```bash
pnpm exec tsc --noEmit
pnpm run lint
pnpm run build
```

### Manual
1. Configurar `.env` con la contraseña de aplicación.
2. `POST /api/email/test` → llega el correo de prueba.
3. Enviar una cotización a la propia cuenta como cliente:
   - Llega con el PDF adjunto.
   - La cotización queda `ENVIADA` con `sentAt`.
   - El deal avanza a `PROPUESTA_ENVIADA`.
   - Aparece la interacción `EMAIL`.
4. Enviar una factura:
   - Llega con el PDF adjunto.
   - `sentAt` queda guardado.
   - El estado de la factura no cambia.
5. Enviar un correo manual desde `/correos` y desde Clientes.
6. Probar con un usuario distinto de `GMAIL_USER` → 403.
7. Probar reenvío de una cotización `ENVIADA` → permitido.
8. Probar cotización `ACEPTADA` → 409.

---

## 10. Riesgos y mitigaciones

| Riesgo | Mitigación |
|---|---|
| La cuenta no permite contraseñas de aplicación | Migrar a Gmail API con OAuth2 |
| El hosting bloquea SMTP saliente | Usar Gmail API por HTTP |
| Límite diario de Gmail | Enviar de a un documento; no usar para campañas |
| Otros usuarios registrados usan tu Gmail | `EMAIL_ALLOWED_USERS` / solo `GMAIL_USER` |
| El correo sale pero la transacción falla | Enviar primero, registrar después; log y aviso en UI |
| Rebotes o spam | El remitente es Gmail real con SPF/DKIM; evitar envíos masivos |
| PDF no se genera en serverless | `runtime = "nodejs"` + `serverExternalPackages` si hace falta |

---

## 11. Fuera de alcance

- Correos masivos o campañas.
- Programación de envíos.
- Adjuntos arbitrarios en el compositor manual.
- Seguimiento de aperturas/ clics.
- Envío desde un dominio propio sin configurar "Enviar como" en Gmail.
- Respuestas entrantes (IMAP) o bandeja de entrada dentro del CRM.
