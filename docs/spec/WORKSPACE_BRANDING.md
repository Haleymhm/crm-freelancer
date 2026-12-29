# Plan: identidad visual por workspace

> Estado: **pendiente de implementación**
> Fecha: 2026-12-29
> Base: correo por workspace de Fase 2 (7.5) y PDFs actuales con `@react-pdf/renderer`
> Alcance: permitir que cada workspace configure su identidad visual —datos de contacto, sitio web, RUT/Tax ID, nota de pie, color de acento y logo— y usarla en cotizaciones, facturas y reportes (pantalla y PDF), manteniendo el comportamiento actual cuando un workspace no configura nada.

---

## 1. Objetivo

Hoy `Workspace` solo tiene `name` y `slug`. Cotizaciones y facturas generan PDF con `@react-pdf/renderer` (`src/lib/pdf.tsx`, `quote-pdf.tsx`, `invoice-pdf.tsx`) al descargar y al adjuntar en el correo, pero no muestran identidad del workspace. Los reportes son una pantalla web con gráficos y exportación CSV; no existe un PDF de reporte.

Este plan agrega una configuración de identidad visual por workspace y la aplica a:

- PDF de cotizaciones (descarga y adjunto de correo).
- PDF de facturas (descarga y adjunto de correo).
- Pantalla `/reportes`.
- Nuevo PDF de reporte.

### Lo que debe quedar garantizado

1. Un workspace sin identidad configurada funciona exactamente igual que hoy.
2. Solo `OWNER` y `ADMIN` pueden ver/editar la configuración de identidad; `MEMBER` no accede.
3. El logo no va cifrado: se guarda como binario validado en base de datos y solo se entrega por endpoint autenticado del propio workspace.
4. Cotización, factura y reporte PDF usan la misma identidad vigente del workspace.
5. La exportación de reporte PDF respeta los límites de `exports` del plan, igual que el CSV.
6. Las sesiones impersonadas no pueden modificar la identidad.
7. Todos los cambios quedan en `workspace_audit_logs` sin binarios ni datos sensibles.

---

## 2. Decisiones adoptadas

| Tema | Decisión |
|---|---|
| Nombre comercial | Se reutiliza `Workspace.name`; no se crea un campo duplicado. |
| Configuración | Nueva tabla `WorkspaceBranding`, máximo una por workspace (`workspaceId @unique`). |
| Logo | Binario en PostgreSQL (`Bytes`), máximo 1 MB, solo PNG/JPEG validados por firma mágica. |
| Color de acento | Hex `#RRGGBB` opcional; sin él se conserva el estilo neutro actual. |
| Documentos | Usan la identidad **actual** del workspace. Congelar la identidad al emitir (snapshot) queda para fase 2. |
| Reportes — pantalla | Cabecera con logo, nombre y datos de contacto del workspace. |
| Reportes — PDF | Nuevo PDF con identidad, período, resumen, tablas y gráficos simples. |
| Reportes — CSV | Se mantiene como datos puros; sin logo ni branding. |
| Permisos | Solo `OWNER` y `ADMIN` administran (`workspace.update` o permiso dedicado equivalente). `MEMBER` solo ve la identidad aplicada en reportes/documentos según los permisos existentes de cada vista. |
| Impersonación | Solo lectura; no puede modificar identidad ni logo. |
| Plataforma | Sin configuración global de branding en esta fase; las variables de entorno no cambian. |

---

## 3. Campos de identidad

| Campo | Tipo | Validación / uso |
|---|---|---|
| `address` | `String?` | Dirección multilínea, máx. 300 caracteres. |
| `phone` | `String?` | Máx. 40 caracteres. |
| `contactEmail` | `String?` | Email válido. |
| `website` | `String?` | URL válida, solo `http://` o `https://`. |
| `taxId` | `String?` | RUT/Tax ID, texto libre, máx. 30 caracteres. |
| `footerNote` | `String?` | Nota de pie de documento, máx. 300 caracteres. |
| `accentColor` | `String?` | Hex `#RRGGBB`; aplica a títulos, líneas y cabeceras. |
| `logoData` | `Bytes?` | PNG/JPEG, máx. 1 MB, validado por firma. |
| `logoMimeType` | `String?` | `image/png` o `image/jpeg`. |
| `logoSize` | `Int?` | Tamaño real en bytes. |
| `logoUpdatedAt` | `DateTime?` | Para ETag/cache-busting del endpoint de logo. |
| `createdById` / `updatedById` | `String` | Trazabilidad de quién creó/actualizó. |
| `createdAt` / `updatedAt` | `DateTime` | Auditoría básica. |

Sin registro de branding, o con campos vacíos, se usa el nombre del workspace y el estilo actual.

---

## 4. Modelo de datos propuesto

### 4.1 `WorkspaceBranding`

- Relación 1:1 con `Workspace` (`workspaceId @unique`, `onDelete: Cascade`).
- Migración aditiva; no requiere backfill ni cambios en registros existentes.
- El logo se guarda en PostgreSQL porque no existe almacenamiento externo (S3/R2) y es un único archivo pequeño por workspace.
- El binario nunca se devuelve en JSON de configuración ni como base64 en la UI; solo por `GET /api/ajustes/identidad/logo`.

### 4.2 Sin cambios en `Quote` / `Invoice` en esta fase

- Los documentos leen el branding vigente al generar el PDF.
- Fase 2 podrá agregar snapshot (`brandingSnapshot Json`) al enviar/emitir para que los documentos históricos conserven la identidad con la que se emitieron.

---

## 5. Panel de configuración del workspace

### 5.1 Ubicación y UX

- Nueva página `/ajustes/identidad`, accesible solo para `OWNER`/`ADMIN` desde el menú del workspace.
- Formulario con: dirección, teléfono, email de contacto, sitio web, RUT/Tax ID, nota de pie y color de acento (selector + campo hex).
- Subida de logo con vista previa, reemplazar y eliminar, con ayuda (formatos, tamaño máximo, fondo recomendado).
- Vista previa de la cabecera de documento con los datos actuales.
- Botón guardar con feedback de éxito/error; mensajes sin respuestas crudas.
- `MEMBER` no ve la pantalla y la API de administración responde `403`.
- Sesión impersonada: modo solo lectura; escrituras bloqueadas.

### 5.2 API propuesta

| Método y ruta | Descripción |
|---|---|
| `GET /api/ajustes/identidad` | Vista de configuración (sin binario). Solo `OWNER`/`ADMIN`. |
| `PUT /api/ajustes/identidad` | Crea/actualiza datos y color de acento. Valida, audita, rate limit. |
| `PUT /api/ajustes/identidad/logo` | Sube/reemplaza logo (`multipart/form-data`). Valida firma, tamaño y dimensiones. |
| `DELETE /api/ajustes/identidad/logo` | Elimina el logo del workspace. Audita. |
| `GET /api/ajustes/identidad/logo` | Entrega el logo del workspace activo. Autenticado, `Content-Type` desde BD, ETag, cache privado, `nosniff`. Cualquier miembro autenticado del workspace puede leerlo (lo usa la pantalla de reportes); nunca público. |

Todas las rutas:

- Resuelven el workspace desde la sesión validada contra `memberships`; nunca del body.
- Exigen `OWNER` o `ADMIN` para lectura de configuración y para todas las escrituras.
- Rechazan sesiones impersonadas para modificar.
- Validan mismo origen y aplican rate limit por usuario/workspace.
- Registran auditoría sin binarios.

---

## 6. Seguridad del logo

- Tamaño máximo 1 MB: comprobar `Content-Length` y el tamaño real leído.
- Aceptar solo PNG y JPEG; rechazar SVG, GIF, WebP y cualquier otro formato.
- Validar la **firma mágica** del archivo, no solo extensión/MIME declarado.
- Limitar dimensiones (referencia: 32 a 2000 px) y proporción extrema.
- No descargar logos desde URLs externas (evita SSRF); solo subida directa.
- Endpoint de entrega: `X-Content-Type-Options: nosniff`, sin cache pública, sin permitir interpretación como HTML.
- Si el logo almacenado está corrupto y falla al renderizar el PDF, el documento se genera sin logo y se registra un warning; nunca se bloquea una cotización o factura por el logo.
- Sanitizar textos y URLs; eliminar caracteres de control antes de renderizar.

---

## 7. Aplicación en documentos

### 7.1 Cotizaciones y facturas

- Helper `src/lib/workspaces/branding.ts` (o equivalente) para resolver la identidad del workspace: datos, color y logo para `@react-pdf/renderer`.
- Extender `renderQuotePdf` y `renderInvoicePdf` en `src/lib/pdf.tsx` con un objeto `branding` opcional; sin él, el diseño actual no cambia.
- Las rutas de descarga (`/api/cotizaciones/[id]/pdf`, `/api/facturas/[id]/pdf`) y de envío por correo (`/api/cotizaciones/[id]/enviar`, `/api/facturas/[id]/enviar`) cargan el branding del workspace (scope ya resuelto por tenant) y lo pasan al renderer. El PDF adjunto usa el mismo renderer que la descarga: ambos idénticos.
- Cabecera propuesta:
  - Izquierda: logo (si existe), nombre comercial, dirección, teléfono, email, sitio web y RUT/Tax ID (solo campos presentes).
  - Derecha: tipo de documento, número y fecha.
- Pie: nota configurable (`footerNote`) si existe, más fecha de generación.
- Color de acento en título/línea de cabecera cuando está definido; sin cambios en cálculos, formato tributario ni numeración.

### 7.2 Reportes

#### Pantalla `/reportes`

- Cabecera con logo (vía `GET /api/ajustes/identidad/logo`), nombre del workspace y datos de contacto presentes.
- Sin branding, se muestra el encabezado actual.

#### PDF de reporte

Nuevo componente `ReportPdf` y renderer `renderReportPdf` con `@react-pdf/renderer`:

- Cabecera con identidad del workspace.
- Período del reporte (`from`/`to` con `formatRangeLabel`).
- Resumen: deals ganados, facturado, por cobrar y facturas vencidas.
- Ingresos mensuales: tabla y barras simples dibujadas con primitivas del PDF (sin capturas del navegador).
- Conversión: ganados, perdidos, activos y tasa.
- Distribución por etapa: tabla con cantidad y valor.
- Pie con nota configurable y fecha de generación.
- Datos desde las mismas funciones de `src/lib/dashboard-data.ts` (`getReportSummary`, `getMonthlyRevenue`, `getDealsConversion`, `getDealsByStage`) con el mismo `DateRange`.

#### Endpoint y cuota

- Nuevo `GET /api/reportes/pdf?from=...&to=...`.
- Botón "Reporte PDF" en `ReportFilters` junto a las exportaciones CSV (`deals`/`invoices`), con el mismo manejo de error y `LimitReachedAlert`.
- El PDF de reporte consume cuota de `exports` igual que el CSV (`checkResourceLimit` + `recordUsageEvent` con metadata del tipo de exportación), para no abrir un bypass de los límites del plan.
- El CSV se mantiene como datos puros, sin branding.

---

## 8. Permisos, auditoría y aislamiento

- Administrar identidad: solo `OWNER`/`ADMIN` (permiso `workspace.update` existente o permiso dedicado equivalente en `src/lib/workspaces/permissions.ts`).
- `MEMBER` no accede a `/ajustes/identidad` ni a la API de administración (`403`); sí ve la identidad aplicada en reportes y documentos según los permisos actuales de esas vistas.
- El workspace siempre se obtiene de la sesión/membership; un tenant nunca lee ni aplica el logo de otro.
- Sesiones impersonadas: solo lectura de vistas; mutaciones de identidad bloqueadas.
- Acciones de auditoría nuevas en `workspace_audit_logs` (`src/lib/workspaces/audit.ts`):
  - `BRANDING_UPDATED` — datos/color; metadata: campos modificados.
  - `BRANDING_LOGO_UPDATED` — subida/reemplazo; metadata: MIME y tamaño, sin binario.
  - `BRANDING_LOGO_REMOVED` — eliminación de logo.
- No se guardan binarios en auditoría ni en logs.

---

## 9. Compatibilidad y migración

- Migración aditiva: nueva tabla `workspace_branding`; sin backfill.
- Workspaces existentes siguen generando documentos y reportes idénticos hasta que configuran identidad.
- Sin flag necesario: la funcionalidad queda activa por defecto.
- `EMAIL_TRANSPORT` y la configuración de correo por workspace (7.5) no cambian.
- Documentación a actualizar al implementar: `README.md`, `PRD.md`, `SAAS_ROADMAP.md`; `.env.example` sin cambios salvo que se documenten límites.

---

## 10. Pruebas y criterios de aceptación

### 10.1 Pruebas unitarias

- Validación de campos: longitudes, email, URL (`http`/`https` solamente) y color hex.
- Validación de logo: PNG/JPEG válido aceptado; MIME falso, SVG, archivo excedido, dimensiones fuera de rango y firma incorrecta rechazados.
- Resolución de branding por `workspaceId` y fallback sin registro.
- Permisos de la API: `OWNER`/`ADMIN` pueden; `MEMBER` recibe `403`; sesión impersonada no modifica.
- Auditoría sin binarios.
- Render de PDF de cotización, factura y reporte con y sin branding.
- Cuota de exportación del PDF de reporte (`exports`) y registro de uso.

### 10.2 Pruebas E2E

- `OWNER` configura datos, color y logo en `/ajustes/identidad`; la vista previa refleja el logo.
- Descarga de cotización y factura con identidad aplicada; el correo adjunta el mismo PDF.
- PDF de reporte se descarga con período e identidad; `/reportes` muestra la identidad.
- `MEMBER` no ve `/ajustes/identidad` y recibe `403` en la API de administración.
- Una sesión impersonada no puede modificar la identidad.
- Un workspace sin branding mantiene documentos y reportes actuales.
- El logo no se filtra entre workspaces.

### 10.3 Criterios de aceptación

1. Un workspace sin configuración propia funciona igual que hoy.
2. Un `OWNER`/`ADMIN` puede cargar/reemplazar/eliminar el logo y guardar todos los datos y el color.
3. Cotizaciones, facturas (descarga y correo), pantalla de reportes y PDF de reporte muestran la identidad configurada.
4. El PDF de reporte respeta el período y los límites de exportación del plan.
5. `MEMBER` no administra la identidad, pero ve la identidad aplicada en reportes y documentos.
6. La impersonación no modifica la identidad ni el logo.
7. Suites unitarias y E2E, `tsc`, `lint`, `build`, `prisma validate` y `git diff --check` en verde.

---

## 11. Fuera de alcance (esta fase)

- Snapshot/congelamiento de la identidad en documentos ya emitidos o enviados (fase 2).
- Branding en correos de autenticación, login o portal público. Las invitaciones ya llevan el nombre del workspace.
- Editor de plantillas de documentos, fuentes personalizadas, múltiples logos o múltiples marcas por workspace.
- Color de acento en la interfaz de la app (sidebar/login): solo documentos y reportes.
- Almacenamiento externo de archivos (S3/R2) ni URLs públicas de logo.
- Firma electrónica/DTE, publicación automática de DNS y configuración global de plataforma desde UI.

---

## 12. Orden de implementación sugerido

1. **Migración y helpers:** `WorkspaceBranding`, validaciones Zod, resolución de branding y validación de logo por firma.
2. **API y permisos:** endpoints de identidad/logo, rate limits, auditoría (`BRANDING_*`) y bloqueo de impersonación.
3. **UI:** página `/ajustes/identidad`, entrada de menú para `OWNER`/`ADMIN`, subida/vista previa/eliminación de logo.
4. **Documentos:** integración en PDF de cotizaciones y facturas (descarga y correo adjunto).
5. **Reportes:** cabecera en pantalla, `ReportPdf` + endpoint, botón de exportación PDF con cuota `exports`.
6. **Pruebas y documentación:** unitarias, E2E, `README.md`, `PRD.md`, `SAAS_ROADMAP.md`.

---

## 13. Fase 2 (posterior)

- Snapshot de identidad en cotizaciones/facturas al emitir/enviar, para que el historial conserve la identidad original del documento.
- Branding en correos de negocio (plantillas HTML) si se requiere coherencia total.
- Almacenamiento externo de logo (S3/R2) si el volumen lo justifica.
