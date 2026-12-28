"use client"

import { BookOpen } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog"

export type EmailProviderChoice = "PLATFORM" | "RESEND" | "GMAIL_SMTP" | "SMTP"

type GuideSection = {
    heading: string
    paragraphs?: string[]
    steps?: string[]
    bullets?: string[]
    code?: string[]
    note?: string
}

type Guide = {
    title: string
    intro: string
    sections: GuideSection[]
}

const GUIDES: Record<EmailProviderChoice, Guide> = {
    PLATFORM: {
        title: "Manual: correo de la plataforma",
        intro:
            "Usa la configuración global del servidor para enviar los correos de negocio del workspace. Es la opción recomendada si no necesitas un remitente propio.",
        sections: [
            {
                heading: "Cuándo usarlo",
                bullets: [
                    "No tienes un dominio o cuenta de correo propio para el workspace.",
                    "Quieres que los correos salgan con el remitente de la plataforma (EMAIL_FROM).",
                    "Prefieres no gestionar credenciales de correo dentro del CRM.",
                ],
            },
            {
                heading: "Qué necesitas",
                bullets: [
                    "Que la plataforma tenga un transporte configurado (Resend, SMTP o mock en E2E).",
                    "El estado se muestra en «Estado actual» como Plataforma: Configurada.",
                    "No debes cargar credenciales en esta pantalla.",
                ],
            },
            {
                heading: "Cómo activarlo",
                steps: [
                    "Selecciona «Usar correo de la plataforma» en Origen del correo.",
                    "Si ya existe una configuración propia guardada, pulsa «Volver al correo de la plataforma».",
                    "Confirma la acción en el diálogo. Se eliminarán las credenciales propias del workspace.",
                    "Los próximos envíos usarán la configuración global; el historial de envíos anteriores se conserva.",
                ],
            },
            {
                heading: "Ten en cuenta",
                bullets: [
                    "Los correos de autenticación (verificación, reset de contraseña y bienvenida) siempre usan la plataforma, incluso si el workspace tiene otro origen.",
                    "No puedes personalizar el remitente ni el replyTo general desde esta opción; el replyTo de cotizaciones, facturas y correos manuales sigue siendo el correo del usuario que envía.",
                    "Si la plataforma no está configurada, los envíos fallarán hasta que configures un proveedor propio o el administrador configure la plataforma.",
                ],
            },
        ],
    },
    RESEND: {
        title: "Manual: Resend propio",
        intro:
            "Envía desde tu propio dominio verificado en Resend. Es la opción recomendada si quieres un remitente profesional y seguimiento de entregas, rebotes y quejas.",
        sections: [
            {
                heading: "Antes de empezar",
                bullets: [
                    "Una cuenta en Resend (resend.com).",
                    "Acceso a la administración DNS de tu dominio para crear registros.",
                    "El dominio del remitente debe estar verificado en Resend.",
                ],
            },
            {
                heading: "1. Verifica tu dominio en Resend",
                steps: [
                    "Entra a Resend → Domains → Add Domain e ingresa tu dominio (por ejemplo, tudominio.cl).",
                    "Agrega en tu proveedor DNS los registros que Resend indique: SPF, DKIM y DMARC.",
                    "Espera a que Resend marque el dominio como Verified. La propagación DNS puede tardar desde minutos hasta 48 horas.",
                ],
            },
            {
                heading: "2. Crea una API key",
                steps: [
                    "En Resend ve a API Keys → Create API Key.",
                    "Elige el permiso de envío (Sending access) y, si quieres, limítala al dominio verificado.",
                    "Copia la clave completa (empieza con re_) en un lugar seguro: Resend no la vuelve a mostrar.",
                ],
            },
            {
                heading: "3. Configura el remitente en el CRM",
                steps: [
                    "En Correo remitente escribe una dirección del dominio verificado (por ejemplo, hola@tudominio.cl).",
                    "Opcional: define Nombre visible y Responder a.",
                    "Pega la API key en API key de Resend.",
                    "Pulsa Guardar configuración. La clave se cifra y no se vuelve a mostrar; al editar, deja el campo vacío para conservar la guardada.",
                ],
            },
            {
                heading: "4. Webhook de entregas (opcional)",
                paragraphs: [
                    "Sin webhook los envíos funcionan, pero el estado queda en enviado o fallido y no se registran entregas, rebotes ni quejas.",
                ],
                steps: [
                    "En Resend ve a Webhooks → Add Endpoint.",
                    "Crea o copia el secreto de firma (empieza con whsec_).",
                    "En el CRM configura o edita Resend y pega el secreto en Secreto de webhook; guarda.",
                    "Copia la URL del webhook que aparece en «Estado actual» y pégala como endpoint en Resend.",
                    "Selecciona los eventos: email.sent, email.delivered, email.bounced, email.complained y email.failed.",
                ],
            },
            {
                heading: "5. Prueba la configuración",
                steps: [
                    "Guarda los cambios y pulsa Enviar prueba.",
                    "El CRM enviará un correo real a tu email de usuario y consumirá un envío de prueba.",
                    "Revisa que llegue, que el remitente sea el configurado y que el estado figure como Verificado.",
                ],
            },
            {
                heading: "Problemas frecuentes",
                bullets: [
                    "«Domain not verified»: faltan registros DNS o aún no propagaron; revisa el estado del dominio en Resend.",
                    "Envío rechazado por remitente: el correo remitente debe pertenecer al dominio verificado.",
                    "No se actualizan rebotes o quejas: falta el secreto de webhook, la URL no está añadida en Resend o los eventos no están seleccionados.",
                    "API key inválida: se revocó o se copió incompleta; crea una nueva y vuelve a guardarla.",
                ],
            },
        ],
    },
    GMAIL_SMTP: {
        title: "Manual: Gmail por SMTP",
        intro:
            "Envía desde una cuenta de Gmail o Google Workspace usando una contraseña de aplicación. El CRM se conecta a smtp.gmail.com por TLS.",
        sections: [
            {
                heading: "Requisitos",
                bullets: [
                    "Una cuenta de Gmail o Google Workspace con la verificación en 2 pasos activada.",
                    "Una contraseña de aplicación generada para el CRM (no sirve la contraseña normal de la cuenta).",
                    "Si usas Google Workspace, que el administrador no haya deshabilitado las contraseñas de aplicación.",
                ],
            },
            {
                heading: "1. Genera la contraseña de aplicación",
                steps: [
                    "Entra a tu Cuenta de Google → Seguridad.",
                    "Activa la Verificación en 2 pasos si aún no la tienes.",
                    "Busca y abre Contraseñas de aplicaciones (myaccount.google.com/apppasswords).",
                    "Crea una aplicación nueva, por ejemplo «CRM Freelancer», y copia la contraseña de 16 caracteres.",
                ],
            },
            {
                heading: "2. Configura en el CRM",
                steps: [
                    "Selecciona Gmail (SMTP) en Origen del correo.",
                    "En Correo remitente escribe la dirección de la cuenta de Gmail (o un alias permitido por ella).",
                    "Opcional: define Nombre visible y Responder a.",
                    "Pega la contraseña de aplicación en Contraseña de aplicación.",
                    "Pulsa Guardar configuración. La contraseña se cifra y no se vuelve a mostrar; al editar, deja el campo vacío para conservar la guardada.",
                    "Pulsa Enviar prueba y revisa la bandeja de entrada.",
                ],
            },
            {
                heading: "Cómo se conecta",
                bullets: [
                    "Servidor fijo: smtp.gmail.com, puerto 465 con TLS directo.",
                    "Usuario SMTP: la misma dirección de Correo remitente.",
                    "No se permiten credenciales en la URL ni conexiones sin TLS.",
                ],
            },
            {
                heading: "Límites y comportamiento",
                bullets: [
                    "Gmail limita aproximadamente a 500 destinatarios por día en cuentas gratuitas (los límites de Google Workspace pueden variar).",
                    "Gmail no ofrece webhook de rebotes o quejas: el estado del envío queda en enviado (SENT) o fallido (FAILED).",
                    "Cada envío de negocio consume la cuota de correo del plan igual que cualquier otro transporte.",
                ],
            },
            {
                heading: "Problemas frecuentes",
                bullets: [
                    "Usuario y contraseña no aceptados: falta la verificación en 2 pasos, la contraseña de aplicación se revocó o se pegó mal.",
                    "«Las contraseñas de aplicación no están disponibles»: tu organización las deshabilitó; usa Resend o un SMTP genérico.",
                    "El remitente es rechazado: usa la dirección exacta de la cuenta autenticada o un alias configurado en Gmail.",
                ],
            },
        ],
    },
    SMTP: {
        title: "Manual: SMTP genérico",
        intro:
            "Conéctate a tu propio servidor SMTP (hosting, proveedor de correo o servidor corporativo) exigiendo TLS en todas las conexiones.",
        sections: [
            {
                heading: "Requisitos",
                bullets: [
                    "Un servidor SMTP con nombre de host público (no localhost ni una IP privada).",
                    "Soporte de TLS: TLS directo (normalmente puerto 465) o STARTTLS (normalmente 587, 25 o 2525).",
                    "Credenciales de SMTP si el servidor las exige.",
                ],
            },
            {
                heading: "Configuración en el CRM",
                steps: [
                    "Selecciona SMTP genérico en Origen del correo.",
                    "Escribe Correo remitente (y opcionalmente Nombre visible y Responder a).",
                    "Ingresa el Servidor SMTP, por ejemplo smtp.tudominio.cl, y elige el Puerto (25, 465, 587 o 2525).",
                    "Marca TLS directo si el puerto es 465. Si lo desactivas, el CRM exige STARTTLS al conectar.",
                    "Escribe Usuario SMTP si el servidor lo requiere y la Contraseña SMTP correspondiente.",
                    "Pulsa Guardar configuración y luego Enviar prueba.",
                ],
            },
            {
                heading: "Seguridad aplicada por el CRM",
                bullets: [
                    "Solo hosts públicos: se rechazan localhost, dominios locales, IPs privadas, reservadas o de enlace local.",
                    "El DNS se resuelve en cada conexión y se conecta a la IP validada verificando el certificado del host original.",
                    "TLS obligatorio: el certificado del servidor debe ser válido y la contraseña solo se envía después de establecer TLS.",
                    "No se permiten credenciales embebidas en la URL del servidor ni saltos a hosts privados (protección SSRF).",
                ],
            },
            {
                heading: "DNS de tu dominio",
                steps: [
                    "Configura SPF, DKIM y DMARC en el DNS del dominio remitente para que los correos no se marquen como spam.",
                    "Usa un correo remitente que tu servidor tenga autorizado a enviar.",
                    "Si tu proveedor usa un subdominio o puerto distinto, revisa su documentación de SMTP.",
                ],
            },
            {
                heading: "Problemas frecuentes",
                bullets: [
                    "Conexión rechazada: el host no es público, el puerto no está permitido o el firewall bloquea la salida.",
                    "Error de certificado: el hostname no coincide con el certificado; usa el nombre exacto que figura en el certificado del servidor.",
                    "Autenticación fallida: revisa usuario y contraseña; si el servidor no usa autenticación, deja ambos campos vacíos.",
                    "STARTTLS no disponible: activa TLS directo solo si el servidor lo soporta (normalmente puerto 465).",
                    "Sin webhook de rebotes/quejas: el estado queda en enviado (SENT) o fallido (FAILED).",
                ],
            },
        ],
    },
}

export function EmailProviderGuideDialog({
    provider,
    onClose,
}: {
    provider: EmailProviderChoice | null
    onClose: () => void
}) {
    const guide = provider ? GUIDES[provider] : null

    return (
        <Dialog open={provider !== null} onOpenChange={(open) => !open && onClose()}>
            <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
                {guide ? (
                    <>
                        <DialogHeader>
                            <DialogTitle className="flex items-center gap-2">
                                <BookOpen aria-hidden="true" className="h-5 w-5" />
                                {guide.title}
                            </DialogTitle>
                            <DialogDescription>{guide.intro}</DialogDescription>
                        </DialogHeader>

                        <div className="space-y-5 text-sm">
                            {guide.sections.map((section) => (
                                <section key={section.heading} className="space-y-2">
                                    <h3 className="font-semibold">{section.heading}</h3>
                                    {section.paragraphs?.map((paragraph) => (
                                        <p
                                            key={paragraph}
                                            className="text-muted-foreground"
                                        >
                                            {paragraph}
                                        </p>
                                    ))}
                                    {section.steps ? (
                                        <ol className="list-decimal space-y-1 pl-5">
                                            {section.steps.map((step) => (
                                                <li key={step}>{step}</li>
                                            ))}
                                        </ol>
                                    ) : null}
                                    {section.bullets ? (
                                        <ul className="list-disc space-y-1 pl-5">
                                            {section.bullets.map((bullet) => (
                                                <li key={bullet}>{bullet}</li>
                                            ))}
                                        </ul>
                                    ) : null}
                                    {section.note ? (
                                        <p className="rounded-md bg-muted p-3 text-xs text-muted-foreground">
                                            {section.note}
                                        </p>
                                    ) : null}
                                </section>
                            ))}
                        </div>

                        <DialogFooter>
                            <Button type="button" variant="outline" onClick={onClose}>
                                Cerrar manual
                            </Button>
                        </DialogFooter>
                    </>
                ) : null}
            </DialogContent>
        </Dialog>
    )
}
