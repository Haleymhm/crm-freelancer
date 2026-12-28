/**
 * Plantillas de correo con estilos inline (compatibles con clientes de email)
 * y una versión en texto plano. Todos los datos dinámicos se escapan.
 */

import { formatCurrency } from "@/lib/money"

export interface RenderedEmail {
    subject: string
    html: string
    text: string
}

const BRAND = "CRM Freelancer"

export function escapeHtml(value: string): string {
    return value
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;")
}

function cleanSubject(value: string): string {
    return value.replace(/[\r\n]+/g, " ").trim().slice(0, 200)
}

function formatMoney(value: number | string): string {
    return formatCurrency(value)
}

function formatDate(value: string | Date | null | undefined): string {
    if (!value) return "—"
    return new Intl.DateTimeFormat("es-CL", {
        day: "2-digit",
        month: "long",
        year: "numeric",
    }).format(new Date(value))
}

function layout(options: {
    heading: string
    intro: string
    bodyHtml: string
    bodyText: string
    footer?: string
}): { html: string; text: string } {
    const safeHeading = escapeHtml(options.heading)
    const safeIntro = escapeHtml(options.intro)
    const footer = options.footer ?? `Enviado desde ${BRAND}.`

    const html = `<!DOCTYPE html>
<html lang="es">
  <body style="margin:0;padding:0;background-color:#f4f5f7;font-family:Arial,Helvetica,sans-serif;color:#1f2933;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f4f5f7;padding:24px 12px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background-color:#ffffff;border-radius:8px;border:1px solid #e4e7eb;overflow:hidden;">
            <tr>
              <td style="background-color:#111827;padding:20px 24px;color:#ffffff;font-size:18px;font-weight:bold;">
                ${BRAND}
              </td>
            </tr>
            <tr>
              <td style="padding:24px;">
                <h1 style="margin:0 0 12px;font-size:20px;line-height:1.3;">${safeHeading}</h1>
                <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#4b5563;">${safeIntro}</p>
                ${options.bodyHtml}
              </td>
            </tr>
            <tr>
              <td style="padding:16px 24px;border-top:1px solid #e4e7eb;font-size:12px;color:#9aa5b1;">
                ${escapeHtml(footer)}
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`

    return {
        html,
        text: [
            options.heading,
            "",
            options.intro,
            "",
            options.bodyText,
            "",
            footer,
        ].join("\n"),
    }
}

function messageBlock(message: string | null | undefined): string {
    if (!message?.trim()) return ""
    return `<div style="margin:0 0 16px;padding:12px 16px;background-color:#f9fafb;border-left:3px solid #d1d5db;font-size:14px;line-height:1.6;white-space:pre-wrap;">${escapeHtml(message.trim())}</div>`
}

function detailsTable(rows: { label: string; value: string }[]): string {
    const html = rows
        .map(
            (row) => `<tr>
                <td style="padding:6px 0;font-size:13px;color:#6b7280;width:140px;">${escapeHtml(row.label)}</td>
                <td style="padding:6px 0;font-size:14px;color:#111827;font-weight:600;">${escapeHtml(row.value)}</td>
            </tr>`
        )
        .join("")
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 16px;">${html}</table>`
}

export function renderQuoteEmail(input: {
    clientName: string
    dealTitle: string
    quoteNumber: string
    total: number | string
    validUntil?: string | Date | null
    message?: string | null
    senderName?: string | null
}): RenderedEmail {
    const subject = cleanSubject(`Cotización ${input.quoteNumber} — ${input.dealTitle}`)
    const rows = [
        { label: "Cotización", value: input.quoteNumber },
        { label: "Proyecto", value: input.dealTitle },
        { label: "Total", value: formatMoney(input.total) },
        ...(input.validUntil
            ? [{ label: "Válida hasta", value: formatDate(input.validUntil) }]
            : []),
    ]

    const bodyHtml = `
        <p style="margin:0 0 16px;font-size:14px;line-height:1.6;">Hola ${escapeHtml(input.clientName)},</p>
        <p style="margin:0 0 16px;font-size:14px;line-height:1.6;">Adjuntamos la cotización solicitada en formato PDF.</p>
        ${detailsTable(rows)}
        ${messageBlock(input.message)}
    `

    const bodyText = [
        `Hola ${input.clientName},`,
        "",
        "Adjuntamos la cotización solicitada en formato PDF.",
        "",
        ...rows.map((row) => `${row.label}: ${row.value}`),
        ...(input.message?.trim() ? ["", input.message.trim()] : []),
    ].join("\n")

    const rendered = layout({
        heading: `Cotización ${input.quoteNumber}`,
        intro: `Hola ${input.clientName}, adjuntamos tu cotización.`,
        bodyHtml,
        bodyText,
        footer: input.senderName
            ? `Enviado por ${input.senderName} desde ${BRAND}.`
            : undefined,
    })

    return { subject, ...rendered }
}

export function renderInvoiceEmail(input: {
    clientName: string
    dealTitle: string
    invoiceNumber: string
    total: number | string
    dueDate: string | Date
    message?: string | null
    senderName?: string | null
}): RenderedEmail {
    const subject = cleanSubject(`Factura ${input.invoiceNumber} — ${input.dealTitle}`)
    const rows = [
        { label: "Factura", value: input.invoiceNumber },
        { label: "Proyecto", value: input.dealTitle },
        { label: "Total", value: formatMoney(input.total) },
        { label: "Vencimiento", value: formatDate(input.dueDate) },
    ]

    const bodyHtml = `
        <p style="margin:0 0 16px;font-size:14px;line-height:1.6;">Hola ${escapeHtml(input.clientName)},</p>
        <p style="margin:0 0 16px;font-size:14px;line-height:1.6;">Adjuntamos la factura en formato PDF.</p>
        ${detailsTable(rows)}
        ${messageBlock(input.message)}
    `

    const bodyText = [
        `Hola ${input.clientName},`,
        "",
        "Adjuntamos la factura en formato PDF.",
        "",
        ...rows.map((row) => `${row.label}: ${row.value}`),
        ...(input.message?.trim() ? ["", input.message.trim()] : []),
    ].join("\n")

    const rendered = layout({
        heading: `Factura ${input.invoiceNumber}`,
        intro: `Hola ${input.clientName}, adjuntamos tu factura.`,
        bodyHtml,
        bodyText,
        footer: input.senderName
            ? `Enviado por ${input.senderName} desde ${BRAND}.`
            : undefined,
    })

    return { subject, ...rendered }
}

export function renderManualEmail(input: {
    message: string
    senderName?: string | null
}): RenderedEmail {
    const bodyHtml = `<div style="margin:0;font-size:14px;line-height:1.6;white-space:pre-wrap;">${escapeHtml(input.message.trim())}</div>`

    const rendered = layout({
        heading: "Mensaje",
        intro: "Te escribimos desde el CRM.",
        bodyHtml,
        bodyText: input.message.trim(),
        footer: input.senderName
            ? `Enviado por ${input.senderName} desde ${BRAND}.`
            : undefined,
    })

    return {
        subject: cleanSubject(`Mensaje de ${input.senderName || BRAND}`),
        ...rendered,
    }
}

export function renderTestEmail(): RenderedEmail {
    const rendered = layout({
        heading: "Prueba de configuración",
        intro: "Si estás leyendo este correo, el envío de correo desde el CRM funciona correctamente.",
        bodyHtml: `<p style="margin:0;font-size:14px;line-height:1.6;">No necesitas hacer nada más.</p>`,
        bodyText: "Si estás leyendo este correo, el envío de correo desde el CRM funciona correctamente.",
    })
    return { subject: `Prueba de correo — ${BRAND}`, ...rendered }
}

export function renderVerificationEmail(input: {
    name?: string | null
    url: string
}): RenderedEmail {
    const bodyHtml = `
        <p style="margin:0 0 16px;font-size:14px;line-height:1.6;">Hola ${escapeHtml(input.name || "de nuevo")},</p>
        <p style="margin:0 0 20px;font-size:14px;line-height:1.6;">Confirma tu correo para activar tu cuenta. El enlace caduca en 24 horas.</p>
        <p style="margin:0 0 20px;">
            <a href="${escapeHtml(input.url)}" style="display:inline-block;background-color:#111827;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:6px;font-size:14px;font-weight:bold;">Verificar correo</a>
        </p>
        <p style="margin:0;font-size:12px;color:#6b7280;word-break:break-all;">${escapeHtml(input.url)}</p>
    `
    const rendered = layout({
        heading: "Verifica tu correo",
        intro: "Confirma tu dirección para activar tu cuenta.",
        bodyHtml,
        bodyText: `Confirma tu correo abriendo este enlace (caduca en 24 horas): ${input.url}`,
    })
    return { subject: `Verifica tu correo — ${BRAND}`, ...rendered }
}

export function renderWorkspaceInvitationEmail(input: {
    workspaceName: string
    inviterName: string
    roleLabel: string
    url: string
    expiresAt: string | Date
}): RenderedEmail {
    const bodyHtml = `
        <p style="margin:0 0 16px;font-size:14px;line-height:1.6;">Hola,</p>
        <p style="margin:0 0 20px;font-size:14px;line-height:1.6;"><strong>${escapeHtml(input.inviterName)}</strong> te invitó a unirte al workspace <strong>${escapeHtml(input.workspaceName)}</strong> con el rol <strong>${escapeHtml(input.roleLabel)}</strong>.</p>
        <p style="margin:0 0 20px;">
            <a href="${escapeHtml(input.url)}" style="display:inline-block;background-color:#111827;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:6px;font-size:14px;font-weight:bold;">Aceptar invitación</a>
        </p>
        <p style="margin:0;font-size:12px;color:#6b7280;word-break:break-all;">${escapeHtml(input.url)}</p>
        <p style="margin:16px 0 0;font-size:12px;color:#6b7280;">El enlace caduca el ${escapeHtml(formatDate(input.expiresAt))} y solo puede usarse una vez.</p>
        <p style="margin:8px 0 0;font-size:12px;color:#6b7280;">Si no esperabas esta invitación, ignora este correo.</p>
    `
    const rendered = layout({
        heading: `Invitación a ${input.workspaceName}`,
        intro: `${input.inviterName} te invitó a colaborar en su workspace.`,
        bodyHtml,
        bodyText: [
            `${input.inviterName} te invitó a unirte a ${input.workspaceName} con el rol ${input.roleLabel}.`,
            "",
            `Acepta la invitación abriendo este enlace (caduca el ${formatDate(input.expiresAt)} y solo puede usarse una vez): ${input.url}`,
            "",
            "Si no esperabas esta invitación, ignora este correo.",
        ].join("\n"),
    })
    return { subject: cleanSubject(`Invitación a ${input.workspaceName} — ${BRAND}`), ...rendered }
}

export function renderWelcomeEmail(input: {
    name?: string | null
    url: string
}): RenderedEmail {
    const greeting = input.name?.trim() || "de nuevo"
    const bodyHtml = `
        <p style="margin:0 0 16px;font-size:14px;line-height:1.6;">Hola ${escapeHtml(greeting)},</p>
        <p style="margin:0 0 16px;font-size:14px;line-height:1.6;">Tu correo ya está verificado y tu cuenta de ${BRAND} está lista para usarse.</p>
        <p style="margin:0 0 16px;font-size:14px;line-height:1.6;">Desde el CRM puedes gestionar clientes, cotizaciones, facturas y seguimiento de tus proyectos.</p>
        <p style="margin:0 0 20px;">
            <a href="${escapeHtml(input.url)}" style="display:inline-block;background-color:#111827;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:6px;font-size:14px;font-weight:bold;">Ir al CRM</a>
        </p>
        <p style="margin:0;font-size:12px;color:#6b7280;word-break:break-all;">${escapeHtml(input.url)}</p>
    `
    const rendered = layout({
        heading: `Bienvenido a ${BRAND}`,
        intro: "Tu cuenta está activa. Esto es lo que puedes hacer ahora.",
        bodyHtml,
        bodyText: [
            `Hola ${input.name?.trim() || "de nuevo"},`,
            "",
            `Tu correo ya está verificado y tu cuenta de ${BRAND} está lista para usarse.`,
            "Desde el CRM puedes gestionar clientes, cotizaciones, facturas y seguimiento de tus proyectos.",
            "",
            `Entra al CRM: ${input.url}`,
        ].join("\n"),
    })
    return { subject: `Bienvenido a ${BRAND}`, ...rendered }
}

export function renderPasswordResetEmail(input: {
    name?: string | null
    url: string
}): RenderedEmail {
    const bodyHtml = `
        <p style="margin:0 0 16px;font-size:14px;line-height:1.6;">Hola ${escapeHtml(input.name || "de nuevo")},</p>
        <p style="margin:0 0 20px;font-size:14px;line-height:1.6;">Recibimos una solicitud para restablecer tu contraseña. El enlace caduca en 1 hora y solo puede usarse una vez.</p>
        <p style="margin:0 0 20px;">
            <a href="${escapeHtml(input.url)}" style="display:inline-block;background-color:#111827;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:6px;font-size:14px;font-weight:bold;">Restablecer contraseña</a>
        </p>
        <p style="margin:0;font-size:12px;color:#6b7280;word-break:break-all;">${escapeHtml(input.url)}</p>
        <p style="margin:16px 0 0;font-size:12px;color:#6b7280;">Si no solicitaste este cambio, ignora este correo.</p>
    `
    const rendered = layout({
        heading: "Restablecer contraseña",
        intro: "Recibimos una solicitud para cambiar tu contraseña.",
        bodyHtml,
        bodyText: `Restablece tu contraseña abriendo este enlace (caduca en 1 hora): ${input.url}`,
    })
    return { subject: `Restablece tu contraseña — ${BRAND}`, ...rendered }
}
