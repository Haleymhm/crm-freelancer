import { describe, expect, it } from "vitest"
import {
    renderInvoiceEmail,
    renderManualEmail,
    renderPasswordResetEmail,
    renderQuoteEmail,
    renderTestEmail,
    renderVerificationEmail,
    renderWelcomeEmail,
    renderWorkspaceInvitationEmail,
} from "@/lib/email-templates"

describe("plantillas de correo transaccional", () => {
    it("la verificación incluye el enlace y escapa HTML", () => {
        const rendered = renderVerificationEmail({
            name: "Ana <script>",
            url: "https://crm.ejemplo.cl/verificar-email?token=abc&x=1",
        })
        expect(rendered.subject).toContain("Verifica tu correo")
        expect(rendered.html).toContain("Ana &lt;script&gt;")
        expect(rendered.html).not.toContain("<script>")
        expect(rendered.html).toContain(
            "https://crm.ejemplo.cl/verificar-email?token=abc&amp;x=1"
        )
        expect(rendered.text).toContain("24 horas")
        expect(rendered.text).toContain("token=abc&x=1")
    })

    it("el reset indica la caducidad de una hora", () => {
        const rendered = renderPasswordResetEmail({
            name: null,
            url: "https://crm.ejemplo.cl/restablecer?token=xyz",
        })
        expect(rendered.subject).toContain("Restablece tu contraseña")
        expect(rendered.text).toContain("1 hora")
        expect(rendered.html).toContain("https://crm.ejemplo.cl/restablecer?token=xyz")
    })

    it("la bienvenida saluda al usuario y enlaza al CRM", () => {
        const rendered = renderWelcomeEmail({
            name: "Camila",
            url: "https://crm.ejemplo.cl/login",
        })
        expect(rendered.subject).toContain("Bienvenido")
        expect(rendered.html).toContain("Hola Camila,")
        expect(rendered.html).toContain("https://crm.ejemplo.cl/login")
        expect(rendered.text).toContain("clientes, cotizaciones, facturas")
    })

    it("cotización incluye número, proyecto, monto y mensaje", () => {
        const rendered = renderQuoteEmail({
            clientName: "Empresa & Cía",
            dealTitle: "Rediseño web",
            quoteNumber: "COT-2026-001",
            total: 1190,
            validUntil: "2026-12-31T00:00:00.000Z",
            message: "Cualquier duda me escribes.",
            senderName: "Haley",
        })
        expect(rendered.subject).toBe("Cotización COT-2026-001 — Rediseño web")
        expect(rendered.html).toContain("Empresa &amp; Cía")
        expect(rendered.html).toContain("COT-2026-001")
        expect(rendered.html).toContain("Rediseño web")
        expect(rendered.text).toContain("Cualquier duda me escribes.")
        expect(rendered.text).toContain("Enviado por Haley")
    })

    it("factura incluye vencimiento y PDF", () => {
        const rendered = renderInvoiceEmail({
            clientName: "Cliente Uno",
            dealTitle: "Mantención",
            invoiceNumber: "FAC-2026-010",
            total: 50000,
            dueDate: "2027-01-15T00:00:00.000Z",
            message: null,
            senderName: null,
        })
        expect(rendered.subject).toBe("Factura FAC-2026-010 — Mantención")
        expect(rendered.html).toContain("Vencimiento")
        expect(rendered.text).toContain("Adjuntamos la factura en formato PDF.")
    })

    it("manual, prueba e invitación conservan asunto y contenido", () => {
        const manual = renderManualEmail({
            message: "Hola equipo",
            senderName: "Ana",
        })
        expect(manual.subject).toBe("Mensaje de Ana")
        expect(manual.html).toContain("Hola equipo")

        const test = renderTestEmail()
        expect(test.subject).toContain("Prueba de correo")
        expect(test.text).not.toContain("SMTP")

        const invitation = renderWorkspaceInvitationEmail({
            workspaceName: "Estudio <Norte>",
            inviterName: "Ana",
            roleLabel: "Miembro",
            url: "https://crm.ejemplo.cl/invitaciones/token",
            expiresAt: "2027-01-01T00:00:00.000Z",
        })
        expect(invitation.subject).toContain("Invitación a Estudio <Norte>")
        expect(invitation.html).toContain("Estudio &lt;Norte&gt;")
        expect(invitation.text).toContain("Ana te invitó")
    })
})
