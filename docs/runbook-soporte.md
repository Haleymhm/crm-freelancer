# Runbook de soporte y antiabuso

Guía operativa para atender cuentas desde el backoffice de `/admin`, aplicar
suspensiones y responder a incidentes de abuso. Todo lo descrito aquí se hace
sin SQL manual y queda auditado.

## 1. Acceso

- El backoffice requiere el rol global `STAFF`.
- Designar staff: `pnpm admin promote persona@dominio.cl`.
- Revocar: `pnpm admin demote persona@dominio.cl`.
- Listar: `pnpm admin list`.
- El rol se valida en la base de datos en cada acceso, así que una revocación
  corta el acceso en la siguiente petición.

## 2. Severidades y primeros tiempos

| Severidad | Ejemplo | Primer respuesta | Resolución |
| --- | --- | --- | --- |
| S1 | Cuenta comprometida, suplantación, envío masivo | 30 min | Suspender y revocar sesiones de inmediato |
| S2 | Abuso de correo, spam desde la cuenta, acceso sospechoso | 2 h | Suspender, revisar auditoría y correo |
| S3 | Problemas de verificación, enlaces caducados, dudas de uso | 1 día hábil | Guiar o reenviar enlace |

## 3. Diagnóstico rápido

1. Busca la cuenta en `/admin` por email, nombre o RUT.
2. Abre el detalle: estado, verificación, último acceso, uso del producto y
   auditoría.
3. Revisa la auditoría del usuario: consultas, suspensiones, revocaciones,
   impersonaciones y notas previas.
4. Comprueba si la cuenta está suspendida y por qué motivo
   (`suspensionReason`).

## 4. Acciones disponibles

Todas se ejecutan desde el detalle del usuario y quedan en la auditoría.

| Acción | Cuándo usarla | Efecto |
| --- | --- | --- |
| Suspender | Abuso confirmado, cuenta comprometida, impago grave | Bloquea login, invalida JWT y corta la sesión en la siguiente navegación |
| Reactivar | Caso resuelto o suspensión automática revisada | Permite volver a iniciar sesión |
| Revocar sesiones | Cambio de contraseña, sospecha de robo de sesión | Invalida los JWT activos sin suspender la cuenta |
| Reenviar verificación | El correo no llegó o el enlace caducó | Genera un token nuevo de 24 h |
| Generar enlace de restablecimiento | El usuario no puede entrar o perdió el acceso al correo | Enlace de un solo uso válido 60 min; compártelo por un canal seguro |
| Nota interna | Contexto de soporte, decisión tomada, seguimiento | Visible solo para staff |
| Impersonar | Reproducir un error con el contexto del usuario | Máximo 30 min, banner visible y auditoría de inicio, fin y expiración |

Reglas: no se puede suspender la propia cuenta, suspender a otro staff, revocar
la propia sesión ni impersonar a otro staff, a uno mismo o a una cuenta
suspendida.

## 5. Criterios de suspensión

Suspende la cuenta si se cumple cualquiera de estos casos:

- Envío masivo o spam a destinatarios que no dieron consentimiento.
- Intento de eludir la cuota de correo creando varias cuentas o automatizando
  envíos.
- Uso del CRM para fraude, suplantación de identidad o documentos falsos.
- Acceso no autorizado confirmado o credenciales filtradas.
- Scraping, automatización agresiva o intentos repetidos de evasión de límites.
- Solicitud del propio titular (cierre o bloqueo preventivo).

Antes de suspender, si hay duda razonable, deja una nota interna con el motivo y
la evidencia consultada. La suspensión automática por cuota de correo se audita
como `EMAIL_QUOTA_EXCEEDED`; revísala antes de reactivar.

## 6. Procedimiento de suspensión (S1/S2)

1. Abre el detalle del usuario y pulsa **Suspender cuenta**.
2. Escribe un motivo claro (queda en `suspensionReason` y en la auditoría).
3. Confirma. La sesión se invalida y el acceso se corta en la siguiente
   navegación.
4. Si hay sospecha de sesión activa, usa **Revocar sesiones** además de la
   suspensión (la suspensión ya invalida los JWT).
5. Deja una nota interna con: fecha, canal, evidencia, acción y siguiente paso.
6. Responde al usuario con la macro correspondiente.

## 7. Reactivación

1. Verifica que el motivo está resuelto y que no hay abuso activo.
2. Pulsa **Reactivar cuenta**.
3. Añade una nota con la decisión y quién la aprobó.
4. Si el usuario perdió el acceso al correo, genera un enlace de
   restablecimiento y compártelo por un canal seguro.

## 8. Antiabuso automático

| Control | Regla | Respuesta |
| --- | --- | --- |
| Dominios desechables | Lista de proveedores temporales y subdominios | `400` con mensaje claro; no se crea la cuenta |
| Ráfaga de registro | 3 intentos por minuto por IP | `429` |
| Registro por red | 5 cuentas por hora por IP | `429` |
| Registro por dispositivo | 3 cuentas por 24 h por cookie `crm_device` | `429` |
| Cuota de correo | 50 correos por cuenta en 24 h (`EMAIL_DAILY_QUOTA`) | `429` y suspensión automática |
| Correos por hora | Límites existentes por tipo (prueba, manual, documento) | `429` |

Notas:

- El límite por dispositivo es best-effort: si el usuario borra la cookie, el
  límite por IP sigue aplicando.
- La cuota de correo cuenta envíos manuales, de cotizaciones, de facturas y de
  prueba. Las verificaciones y recuperaciones no consumen cuota.
- Un operador puede permitir dominios concretos con `ALLOWED_EMAIL_DOMAINS`
  (separados por coma).

## 9. Macros de respuesta

**Verificación pendiente**

> Hola {nombre}: tu cuenta está creada, pero falta confirmar el correo. Te
> reenviamos el enlace de verificación; caduca en 24 horas. Si no llega, revisa
> spam o respóndenos y lo revisamos.

**Enlace de restablecimiento**

> Hola {nombre}: generamos un enlace de restablecimiento de un solo uso válido
> 60 minutos. Por seguridad, no lo compartas. Si no solicitaste el cambio,
> avísanos de inmediato.

**Suspensión por abuso**

> Hola {nombre}: suspendimos preventivamente tu cuenta por un uso que infringe
> las condiciones (envío masivo o automatizado). Revisaremos el caso y te
> contactaremos. Si crees que es un error, responde a este correo con el
> contexto.

**Suspensión automática por cuota**

> Hola {nombre}: tu cuenta alcanzó el límite diario de envíos y quedó bloqueada
> preventivamente. Cuéntanos qué necesitas enviar y revisaremos la reactivación.

**Reactivación**

> Hola {nombre}: revisamos el caso y reactivamos tu cuenta. Ya puedes iniciar
> sesión. Si el problema vuelve, respóndenos con el detalle.

**Solicitud de información**

> Hola {nombre}: para revisar tu caso necesitamos el correo de la cuenta, la
> fecha aproximada del problema y una captura del error. No nos envíes tu
> contraseña.

## 10. Escalado

- S1 con datos de terceros o riesgo legal: escala al responsable del servicio y
  conserva la auditoría; no borres registros.
- Fallos de envío o SMTP: revisa la configuración de correo y los logs del
  servidor (`email_delivery_failed`) sin exponer credenciales.
- Errores del producto: abre un incidente con pasos de reproducción, usuario,
  fecha y captura.

## 11. Privacidad y registro

- La auditoría guarda actor, objetivo, IP y fecha; nunca contraseñas.
- Las notas internas pueden contener datos personales: escribe solo lo
  necesario.
- La impersonación debe tener un motivo verificable y se audita al iniciar,
  finalizar o expirar.
- Durante una impersonación el workspace activo es el del usuario objetivo y el
  selector de workspace queda bloqueado; al salir se restaura el del staff.
- La composición de un workspace (invitaciones, cambios de rol, expulsiones y
  transferencia de propiedad) se audita en `workspace_audit_logs`; no debe
  confundirse con `admin_audit_logs`, que registra acciones del staff. Un
  problema de acceso a un workspace compartido se diagnostica revisando la
  membership vigente en `memberships`: el rol del JWT no concede permisos por sí
  solo, y retirar la membership o degradar el rol surte efecto en la siguiente
  petición.
