import "server-only"
import { createElement, type ReactElement } from "react"
import { renderToBuffer, type DocumentProps } from "@react-pdf/renderer"
import { QuotePdf } from "@/components/cotizaciones/quote-pdf"
import { InvoicePdf, type InvoicePdfData } from "@/components/facturas/invoice-pdf"

interface QuotePdfData {
    quoteNumber: string
    items: { description: string; quantity: number; unitPrice: number; total: number }[]
    subtotal: number
    tax: number
    total: number
    validUntil: string | null
    notes: string | null
    createdAt: string
    deal: {
        title: string
        client: { name: string; type?: string } | null
    }
}

function toDocument(element: ReactElement): ReactElement<DocumentProps> {
    return element as unknown as ReactElement<DocumentProps>
}

export async function renderQuotePdf(quote: QuotePdfData): Promise<Buffer> {
    return renderToBuffer(toDocument(createElement(QuotePdf, { quote })))
}

export async function renderInvoicePdf(invoice: InvoicePdfData): Promise<Buffer> {
    return renderToBuffer(toDocument(createElement(InvoicePdf, { invoice })))
}
