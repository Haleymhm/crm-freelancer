# Plan: configuración de correo por workspace

> Estado: **propuesta de definiciones — pendiente de implementación**
> Fecha: 2026-12-28
> Base: Fase 2 — Correo transaccional confiable (configuración global por variables de entorno)
> Alcance: permitir que cada workspace elija y configure su propio proveedor de correo para los envíos de negocio, manteniendo la configuración de plataforma como fallback y para los correos de autenticación.

---

## 1. Objetivo

Hoy todos los workspaces comparten la configuración global definida por variables de entorno (`EMAIL_TRANSPORT`, `EMAIL_FROM`, `RESEND_API_KEY`, `SMTP_*`, etc.). Esta propuesta introduce una configuración de correo por workspace para que cada tenant pueda enviar sus cotizaciones, facturas, correos manuales e invitaciones desde su propia cuenta o dominio, sin dejar de tener un fallback operado por la plataforma.

### Lo que debe quedar garantizado

1. Un workspace puede seguir usando el correo de la plataforma sin configurar nada.
2. Un workspace puede configurar **Resend**, **Gmail por SMTP** o **SMTP genérico**.
3. Los correos de autenticación (verificación, reset y bienvenida) **siempre** salen con la configuración de la plataforma.
4. Las credenciales se guardan cifradas en base de datos y nunca se devuelven al cliente.
5. Las cuotas del plan y la cuota antiabuso diaria siguen aplicando igual que hoy.
6. Si un workspace tiene una configuración propia y falla, el envío falla de forma visible; no se hace fallback silencioso a la plataforma.
7. La configuración actual por variables de entorno sigue funcionando y se conserva como configuración de plataforma.

---

## 2. Decisiones adoptadas

| Tema | Decisión |
|---|---|
| Configuración de plataforma | Se mantiene por variables de entorno (Fase 2). Es el fallback por defecto y la única configuración para correos de autenticación. |
| Configuración por workspace | Máximo **una configuración activa** por workspace. Si no existe o está deshabilitada, se usa la de plataforma. |
| Proveedores soportados | `RESEND`, `GMAIL_SMTP` y `SMTP` genérico. |
| Resolución por envío | El tipo de correo decide qué configuración se resuelve: plataforma o workspace. |
| Fallback | Solo cuando el workspace no tiene configuración activa. Si la tiene y falla, no se sustituye por la de plataforma. |
| Correos de autenticación | Siempre con la configuración de plataforma, aunque el usuario pertenezca a un workspace con correo propio. |
| Correos de negocio | Cotizaciones, facturas, correos manuales, pruebas e invitaciones usan la configuración del workspace si existe. |
| Quién administra | Solo `OWNER` y `ADMIN` del workspace. `MEMBER` no puede ver ni editar la configuración. |
| Secretos | Cifrados con AES-256-GCM en base de datos. La API los devuelve enmascarados y nunca en claro. |
| Prueba de configuración | Envía un correo real al email del usuario que pulsa "Enviar prueba", con rate limit y trazabilidad. |
| Seguimiento de entrega | Resend usa webhook firmado por configuración. Gmail y SMTP genérico solo registran `SENT`/`FAILED` (no tienen webhook de rebotes). |
| Auditoría | Todo cambio, prueba o desactivación queda en `workspace_audit_logs` sin incluir secretos. |
| Cuotas | No cambian: los tipos facturables siguen consumiendo cuota; autenticación e invitaciones se registran sin descontar cupo. |
| Configuración de plataforma en UI | No forma parte de esta fase; sigue gestionándose por variables de entorno. |

---

## 3. Clasificación de correos

La configuración se resuelve por tipo de envío (`kind` en `email_sends`):

| Tipo (`kind`) | Configuración usada | Motivo |
|---|---|---|
| `auth_verification` | Plataforma | Evita que una configuración de workspace rota bloquee la verificación de cuentas. |
| `auth_password_reset` | Plataforma | Recuperación de acceso no puede depender de credenciales del tenant. |
| `auth_welcome` | Plataforma | Correo informativo de cuenta, no de negocio. |
| `invitation` | Workspace (o plataforma si no hay configuración activa) | La invitación representa al workspace y debe llevar su identidad. |
| `quote` | Workspace (o plataforma) | Documento comercial del workspace. |
| `invoice` | Workspace (o plataforma) | Documento comercial del workspace. |
| `manual` | Workspace (o plataforma) | Comunicación comercial del workspace. |
| `test` | Workspace (o plataforma) | Debe probar exactamente la configuración que se usará en los envíos de negocio. |

En la práctica, el contexto que resuelve la configuración se calcula en el servidor con el `workspaceId` activo de la sesión y el `kind` del envío. Nunca se acepta un `workspaceId` o una configuración enviados por el cliente para decidir credenciales.

---

## 4. Proveedores soportados

### 4.1 Plataforma (env)

Comportamiento actual de la Fase 2 sin cambios:

- `EMAIL_TRANSPORT=resend` + `RESEND_API_KEY` + `EMAIL_FROM`.
- `EMAIL_TRANSPORT=smtp` + `SMTP_*` o compatibilidad legada con `GMAIL_USER`/`GMAIL_APP_PASSWORD`.
- `EMAIL_TRANSPORT=mock` solo en desarrollo/test o con `E2E=true`.

### 4.2 Resend propio

| Campo | Obligatorio | Descripción |
|---|---|---|
| `apiKey` | Sí | API key de la cuenta Resend del workspace, cifrada. |
| `fromEmail` | Sí | Remitente de un dominio verificado en esa cuenta Resend. |
| `fromName` | No | Nombre visible; por defecto el nombre del workspace o "CRM Freelancer". |
| `replyTo` | No | Dirección de respuesta por defecto; si se omite, se usa el email del usuario que envía. |
| `webhookSecret` | No (recomendado) | Secreto Svix `whsec_...`, cifrado. Sin él no se actualizan estados de entrega/rebote/queja. |

- El dominio debe estar verificado en Resend con **SPF, DKIM y DMARC**. La app no publica DNS; el usuario lo configura en su proveedor de dominio.
- La API key se valida al guardar con una llamada de solo lectura si es posible, y siempre al pulsar "Enviar prueba".
- El remitente debe pertenecer al dominio verificado; si Resend rechaza `from`, el error se muestra sin exponer la API key.

### 4.3 Gmail por SMTP

| Campo | Obligatorio | Descripción |
|---|---|---|
| `fromEmail` | Sí | Cuenta de Gmail; es el remitente y el usuario SMTP. |
| `appPassword` | Sí | Contraseña de aplicación de 16 caracteres, cifrada. Requiere verificación en 2 pasos. |
| `fromName` | No | Nombre visible. |
| `replyTo` | No | Respuesta por defecto; si se omite, el email del usuario que envía. |

Valores fijos en servidor: `smtp.gmail.com`, puerto `465`, `secure=true`. El usuario no puede cambiarlos desde la UI.

Limitaciones que la UI debe mostrar:

- Límite de Gmail (~500 destinatarios/día en cuentas gratuitas).
- Algunos administradores de Google Workspace desactivan las contraseñas de aplicación.
- No hay webhook de rebotes/quejas; el estado queda en `SENT` o `FAILED`.
- OAuth2 con Gmail API queda fuera de esta fase (ver sección 13).

### 4.4 SMTP genérico

| Campo | Obligatorio | Descripción |
|---|---|---|
| `host` | Sí | Servidor SMTP; se valida contra SSRF (sección 8). |
| `port` | Sí | Puerto permitido: `25`, `465`, `587` o `2525`. |
| `secure` | Sí | `true` para TLS directo (normalmente 465); `false` para STARTTLS (normalmente 587). |
| `user` | No | Usuario SMTP si el servidor lo requiere. |
| `password` | No | Contraseña SMTP, cifrada. Obligatoria si hay usuario. |
| `fromEmail` | Sí | Remitente; debe ser una dirección válida. |
| `fromName` | No | Nombre visible. |
| `replyTo` | No | Respuesta por defecto. |

Reglas adicionales:

- Si hay autenticación, se exige TLS; no se permite enviar usuario/contraseña en claro.
- No se permiten credenciales embebidas en la URL del host.
- No hay webhook de seguimiento; estado `SENT`/`FAILED`.

---

## 5. Resolución de la configuración de envío

### 5.1 Orden de resolución

```text
sendTrackedEmail({ kind, workspaceId, ... })
        │
        ├─ kind de autenticación (auth_verification | auth_password_reset | auth_welcome)
        │     └─► configuración de plataforma (env)
        │
        └─ kind de negocio (quote | invoice | manual | test | invitation)
              ├─ ¿existe WorkspaceEmailConfig activa para workspaceId?
              │     ├─ sí → usar esa configuración
              │     └─ no → usar configuración de plataforma (env)
              └─ si la configuración elegida no está completa → error EMAIL_NOT_CONFIGURED
```

### 5.2 Sin fallback silencioso

- Si el workspace **no tiene** configuración activa, se usa la de plataforma.
- Si el workspace **tiene** configuración activa y el proveedor la rechaza (API key inválida, dominio no verificado, credenciales SMTP rechazadas, timeout, etc.), el envío queda en `FAILED` con el error sanitizado y la UI informa el problema. **No se reenvía por la plataforma.**
- Motivo: evita que un documento del workspace salga con un remitente inesperado y permite detectar la configuración rota.
- Si el workspace desactiva su configuración (`enabled=false`) o la elimina, los envíos siguientes vuelven a la configuración de plataforma.

### 5.3 Remitente y `replyTo`

| Campo | Regla |
|---|---|
| `from` | `fromName <fromEmail>` de la configuración resuelta (workspace o plataforma). |
| `replyTo` | Prioridad: 1) `replyTo` definido en la configuración del workspace; 2) email del usuario autenticado que envía; 3) sin `replyTo` si no hay usuario (no aplica a los correos actuales). |
| Correos de autenticación | Usan el `from` de plataforma y el comportamiento actual de la Fase 2. |

En las pruebas de configuración, el destinatario es el email del usuario que pulsa "Enviar prueba"; no se permite elegir un destinatario arbitrario para evitar abuso.

---

## 6. Modelo de datos propuesto

### 6.1 `WorkspaceEmailConfig`

```prisma
enum WorkspaceEmailProvider {
    RESEND
    GMAIL_SMTP
    SMTP
}

model WorkspaceEmailConfig {
    id                         String                  @id @default(uuid())
    workspaceId                String                  @unique
    provider                   WorkspaceEmailProvider
    fromEmail                  String
    fromName                   String?
    replyTo                    String?

    // Resend
    resendApiKeyEncrypted      String?
    resendWebhookSecretEncrypted String?

    // SMTP / Gmail
    smtpHost                   String?
    smtpPort                   Int?
    smtpSecure                 Boolean                 @default(true)
    smtpUser                   String?
    smtpPasswordEncrypted      String?

    enabled                    Boolean                 @default(true)
    lastVerifiedAt             DateTime?
    lastError                  String?
    lastErrorAt                DateTime?

    createdById                String
    updatedById                String
    createdAt                  DateTime                @default(now())
    updatedAt                  DateTime                @updatedAt

    workspace Workspace @relation(fields: [workspaceId], references: [id], onDelete: Cascade)

    @@map("workspace_email_configs")
}
```

Notas:

- `workspaceId` es único: una sola configuración por workspace.
- Los campos secretos (`resendApiKeyEncrypted`, `resendWebhookSecretEncrypted`, `smtpPasswordEncrypted`) guardan un sobre cifrado con versión, IV, tag y ciphertext; nunca el valor en claro.
- Para `GMAIL_SMTP`, el servidor normaliza `smtpHost="smtp.gmail.com"`, `smtpPort=465`, `smtpSecure=true` y `smtpUser=fromEmail`; solo se guardan la contraseña de aplicación cifrada y los campos comunes.
- No se guardan secretos en `metadata`, logs ni respuestas de API.

### 6.2 Cambios en `EmailSend`

Añadir trazabilidad de la configuración usada:

```prisma
enum EmailConfigSource {
    PLATFORM
    WORKSPACE
}

model EmailSend {
    // campos actuales de Fase 2...
    configSource     EmailConfigSource @default(PLATFORM)
    emailConfigId    String?
    fromEmail        String?
}
```

- `configSource` indica si el envío usó plataforma o workspace.
- `emailConfigId` referencia la configuración del workspace cuando aplica.
- `fromEmail` se guarda para diagnóstico sin necesidad de descifrar la configuración.
- La migración es aditiva y compatible con los registros existentes (`configSource=PLATFORM`).

### 6.3 Cifrado de secretos

- Algoritmo: **AES-256-GCM**.
- Clave: nueva variable de entorno `EMAIL_CONFIG_ENCRYPTION_KEY`, 32 bytes en base64 (generar con `openssl rand -base64 32`).
- Formato del sobre: `v1:<iv_base64>:<authTag_base64>:<ciphertext_base64>`.
- IV aleatorio de 12 bytes por cada cifrado; nunca se reutiliza.
- Solo se descifra en el módulo `server-only` de correo, en el momento de enviar o probar.
- Si la clave no está definida, se permite seguir usando la configuración de plataforma, pero las rutas de configuración por workspace responden error de configuración del servidor; no se guardan secretos sin cifrar.
- Rotación de clave: queda documentada como procedimiento operativo posterior; el prefijo de versión permite migrar el formato.

---

## 7. Panel de configuración del workspace

### 7.1 Ubicación y UX

- Nueva página de ajustes del workspace, por ejemplo `/ajustes/correo` (nombre de trabajo; debe ser accesible desde el menú del workspace para `OWNER` y `ADMIN`).
- Selector de origen:
  1. **Usar correo de la plataforma** (por defecto; sin formulario de credenciales).
  2. **Resend propio**.
  3. **Gmail (SMTP)**.
  4. **SMTP genérico**.
- Para cada proveedor, formulario con los campos de la sección 4, ayuda contextual y estado actual:
  - Origen activo: Plataforma / Workspace.
  - Proveedor configurado y remitente visible.
  - Estado de verificación: "Sin probar", "Verificado el ...", "Último error: ...".
  - Botón **Enviar prueba** (al email del usuario actual) con feedback de éxito/error.
  - Botón **Volver al correo de la plataforma** (desactiva/elimina la configuración del workspace con confirmación).
- Los secretos nunca se muestran; si el usuario no cambia un secreto, se conserva el guardado. Al reemplazarlo, se cifra de nuevo. Se muestra solo un indicador de "configurado" o un fragmento enmascarado.
- En caso de error de proveedor, mostrar mensaje comprensible sin exponer respuestas crudas que puedan filtrar datos.

### 7.2 Estado de la configuración

- Guardar una configuración **no** la marca como verificada; `lastVerifiedAt` se actualiza solo tras un envío de prueba exitoso.
- Un cambio de proveedor o de credenciales limpia `lastVerifiedAt` y el último error.
- Un fallo de envío actualiza `lastError` y `lastErrorAt`, y se muestra en la UI; no se desactiva automáticamente la configuración para no interrumpir envíos por un fallo transitorio.
- Si no hay configuración de workspace, la UI muestra "Usando correo de la plataforma".

### 7.3 API propuesta

Rutas de trabajo (nombres a alinear con las convenciones finales del proyecto):

| Método y ruta | Descripción |
|---|---|
| `GET /api/ajustes/correo` | Devuelve configuración activa, proveedor, remitente, estado de verificación y último error; secretos enmascarados. |
| `PUT /api/ajustes/correo` | Crea o actualiza la configuración del workspace activo. Valida campos, cifra secretos y audita. |
| `DELETE /api/ajustes/correo` | Elimina o desactiva la configuración del workspace y vuelve al correo de plataforma. Audita. |
| `POST /api/ajustes/correo/test` | Envía un correo de prueba al email del usuario autenticado usando la configuración que se guardará o la guardada, según se defina; rate limit y registro en `email_sends`. |

Todas las rutas:

- Resuelven el workspace desde la sesión y validan membresía y rol en base de datos.
- Exigen `OWNER` o `ADMIN`; `MEMBER` recibe `403`.
- Rechazan sesiones impersonadas para modificar o probar la configuración (solo lectura si se habilita).
- Validan mismo origen y aplican rate limit por usuario/workspace.
- Registran auditoría sin secretos.

---

## 8. Seguridad

### 8.1 Credenciales y secretos

- Cifrado en reposo con AES-256-GCM (sección 6.3).
- Secretos solo en servidor (`server-only`), nunca en el bundle cliente ni en logs.
- Las respuestas de API enmascaran secretos; no se devuelve ni el ciphertext.
- Los errores del proveedor se sanitizan antes de guardarlos o mostrarlos.
- No se registran cuerpos de correo, cabeceras con credenciales ni respuestas completas de Resend/SMTP.

### 8.2 Validación SMTP y prevención de SSRF

Un SMTP configurable por el usuario es un vector de SSRF y de envío no deseado; se aplican estas reglas:

- Solo se permiten hosts públicos: rechazar `localhost`, IPs privadas, loopback, link-local, CGNAT, multicast, metadata cloud y equivalentes IPv6 (`::1`, `fc00::/7`, `fe80::/10`, etc.).
- Resolver DNS antes de conectar y comprobar **todas** las direcciones A/AAAA; rechazar si alguna es privada o reservada. Repetir la comprobación en cada conexión para mitigar DNS rebinding.
- Puertos permitidos: `25`, `465`, `587`, `2525`. Rechazar cualquier otro.
- TLS obligatorio: `secure=true` usa TLS directo; `secure=false` exige STARTTLS y falla si el servidor no lo ofrece. No se permite autenticación sin TLS.
- Timeouts cortos de conexión y de socket; límite de tamaño de adjuntos igual al actual.
- No seguir redirecciones SMTP ni aceptar hosts con esquema, ruta o credenciales embebidas.

### 8.3 Permisos y aislamiento

- Solo `OWNER`/`ADMIN` gestionan la configuración; `MEMBER` no accede a credenciales ni a la pantalla de edición.
- El workspace se toma de la sesión validada contra `memberships`; nunca del body.
- Un envío de negocio de un workspace solo puede resolver la configuración de ese workspace o la de plataforma; no puede usar la configuración de otro tenant.
- `EMAIL_ALLOWED_USERS` aplica a la configuración de plataforma. Con configuración propia del workspace, el permiso de envío se deriva de la membresía y del rol sobre el recurso; la configuración sigue siendo administrable solo por `OWNER`/`ADMIN`.
- Las sesiones impersonadas no pueden modificar ni probar la configuración de correo.
- Los cambios y pruebas se auditan en `workspace_audit_logs` con acciones nuevas (por ejemplo `EMAIL_CONFIG_UPDATED`, `EMAIL_CONFIG_TESTED`, `EMAIL_CONFIG_REMOVED`) sin secretos en `metadata`.

---

## 9. Webhook de Resend por configuración

### 9.1 Plataforma

Sin cambios: `POST /api/webhooks/resend` valida la firma Svix con `RESEND_WEBHOOK_SECRET` y actualiza los envíos de plataforma. Solo debe poder actualizar envíos con `configSource=PLATFORM` (o sin configuración de workspace asociada).

### 9.2 Workspace con Resend propio

Cada workspace con Resend puede tener su propio secreto de webhook. Propuesta:

- URL por configuración: `POST /api/webhooks/resend/[configId]`.
- Al recibir el evento:
  1. Buscar `WorkspaceEmailConfig` por `configId` (sin confiar en datos del payload para decidir el tenant).
  2. Descifrar su `resendWebhookSecret`.
  3. Validar firma Svix y ventana de tiempo antes de procesar.
  4. Parsear el evento y localizar `EmailSend` por `providerMessageId` **y** verificar que pertenece a esa configuración/workspace.
  5. Actualizar estado de forma idempotente (`DELIVERED`, `DELAYED`, `BOUNCED`, `COMPLAINED`, `FAILED`).
- Configuración desconocida, sin secreto, evento desconocido o envío no encontrado: respuesta `2xx` idempotente sin filtrar información y sin actualizar nada.
- La URL exacta que debe pegar el usuario en Resend se muestra en el panel una vez guardado el secreto.
- Si no se configura `webhookSecret`, el envío funciona pero el seguimiento queda en `SENT`/`FAILED`.

### 9.3 Gmail y SMTP genérico

- No existe webhook de rebotes/quejas. El estado queda en `SENT` o `FAILED` con el error sanitizado.
- La UI debe indicar esta limitación al elegir Gmail o SMTP genérico.

---

## 10. Cuotas, límites y auditoría

- Las cuotas del plan y la cuota antiabuso diaria de la Fase 2 no cambian: usar proveedor propio **no exime** de los límites del workspace.
- Solo `quote`, `invoice`, `manual` y `test` consumen cuota. `auth_*` e `invitation` se registran para trazabilidad sin descontar cupo.
- La prueba de configuración (`test`) cuenta como envío facturable y respeta el rate limit correspondiente.
- Los intentos fallidos de envío siguen la misma política actual de cuota; no se crea una excepción por proveedor.
- Eventos auditados en `workspace_audit_logs`:
  - `EMAIL_CONFIG_UPDATED` (alta/cambio de proveedor, remitente, campos no secretos; indicar si se rotó un secreto).
  - `EMAIL_CONFIG_TESTED` (resultado, proveedor, sin credenciales).
  - `EMAIL_CONFIG_REMOVED` (vuelta a plataforma).
- No se guardan secretos en auditoría ni en `EmailSend.error`.

---

## 11. Compatibilidad y migración

- **Sin configuración por workspace:** todos los workspaces existentes siguen usando la configuración de plataforma por defecto. No se requiere migrar datos.
- La tabla `workspace_email_configs` es nueva y opcional.
- `EmailSend` recibe columnas aditivas con valores por defecto para registros históricos (`configSource=PLATFORM`).
- La configuración global de Fase 2 sigue siendo la única fuente para correos de autenticación y el fallback de negocio.
- El flag `WORKSPACES` no cambia el comportamiento de correo: el workspace activo se resuelve igual que para el resto de datos; con `WORKSPACES=false` cada cuenta opera sobre su workspace personal.
- `EMAIL_TRANSPORT` y las variables de Fase 2 se mantienen sin cambios.

---

## 12. Pruebas y criterios de aceptación

### 12.1 Pruebas unitarias

- Resolución de configuración por `kind`: autenticación siempre plataforma; negocio usa workspace si está activo y plataforma si no.
- Sin fallback silencioso cuando la configuración del workspace falla.
- Permisos: `OWNER`/`ADMIN` pueden gestionar; `MEMBER` recibe `403`; sesión impersonada no puede modificar/probar.
- Cifrado/descifrado AES-256-GCM, IV aleatorio, formato de sobre y rechazo de clave inválida.
- Validación de formularios y de SMTP (hosts privados, puertos no permitidos, TLS obligatorio, credenciales incompletas).
- Envío por Resend con remitente y `replyTo` de la configuración; envío por Gmail/SMTP con mapeo correcto de campos.
- Webhook por configuración: firma válida, firma inválida, secreto ausente, evento de otro workspace/configuración ignorado, idempotencia.
- Cuotas: proveedor propio no altera el consumo de cuota ni exime de límites.

### 12.2 Pruebas E2E

- `OWNER` configura Resend o Gmail en `/ajustes/correo`, guarda y envía prueba con transporte mock; la configuración se refleja en el workspace.
- `MEMBER` no ve la pantalla ni puede llamar a la API (`403`).
- Volver al correo de plataforma restaura el origen y los envíos de negocio usan la configuración de plataforma.
- Un envío de cotización usa `fromEmail` del workspace y `replyTo` configurado (o el del usuario).
- Los correos de verificación/reset siguen saliendo con la configuración de plataforma aunque el workspace tenga correo propio.
- Un secreto guardado nunca aparece en respuestas de la API ni en la UI.

### 12.3 Criterios de aceptación

1. Un workspace sin configuración propia funciona igual que en la Fase 2.
2. Un `OWNER`/`ADMIN` puede configurar Resend, Gmail o SMTP genérico, probarlo y volver a la configuración de plataforma.
3. Las credenciales quedan cifradas y nunca se exponen en claro.
4. Los correos de negocio salen con la identidad del workspace cuando tiene configuración activa; los de autenticación siempre con la plataforma.
5. Un fallo de la configuración propia queda registrado como `FAILED` visible, sin fallback silencioso.
6. Las cuotas, límites, auditoría y permisos se mantienen.
7. Suite de pruebas unitarias y E2E en verde, además de `tsc`, `lint`, `build`, `prisma validate` y `git diff --check`.

---

## 13. Fuera de alcance

- OAuth2 de Gmail API (se mantiene SMTP con contraseña de aplicación; OAuth2 queda para una fase posterior si hay demanda).
- Configuración de la plataforma desde UI (sigue por variables de entorno).
- Múltiples configuraciones simultáneas o múltiples dominios por workspace.
- Campañas, correos masivos, programación de envíos, respuestas entrantes (IMAP) y seguimiento de aperturas/clics.
- Publicación automática de registros DNS (SPF/DKIM/DMARC) en el proveedor del dominio.
- Correos de autenticación con la identidad del workspace.

---

## 14. Orden de implementación sugerido

1. **Migración y cifrado:** `WorkspaceEmailConfig`, `EmailConfigSource`, columnas de `EmailSend`, helper de cifrado y `EMAIL_CONFIG_ENCRYPTION_KEY`.
2. **Resolución y transporte:** separar configuración de plataforma y configuración resuelta por envío; adaptar `sendTrackedEmail` y las plantillas sin cambiar su contrato.
3. **API y permisos:** endpoints de lectura/escritura/prueba/eliminación, validaciones SMTP/SSRF, auditoría y rate limits.
4. **UI:** página `/ajustes/correo`, selector de proveedor, formularios, estado y prueba.
5. **Webhook por configuración:** endpoint con `configId`, secreto cifrado y validación estricta de pertenencia.
6. **Pruebas y documentación:** unitarias, E2E, actualización de `README.md`, `.env.example`, `PRD.md` y `SAAS_ROADMAP.md`.
7. **Entrega por etapas si se decide acotar:** Resend propio + fallback primero, y Gmail/SMTP genérico después, sin cambiar el contrato de configuración ni la resolución por tipo de correo.
