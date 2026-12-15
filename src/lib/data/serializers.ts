import "server-only"
import type {
    ClientType,
    DealStage,
    InteractionType,
    InvoiceStatus,
    Prisma,
    QuoteStatus,
} from "@prisma/client"
import type {
    ClientDTO,
    DealDTO,
    InteractionDTO,
    InvoiceDTO,
    LineItemDTO,
    QuoteDTO,
    QuoteSummaryDTO,
    ReminderDTO,
    ProductDTO,
} from "@/types/crm"
import { grossPriceFromNet } from "@/lib/products/pricing"

type DecimalLike = Prisma.Decimal | number | string

function toNumber(value: DecimalLike | null | undefined): number {
    if (value === null || value === undefined) return 0
    return Number(value)
}

function toIso(date: Date | string): string {
    return date instanceof Date ? date.toISOString() : new Date(date).toISOString()
}

function toNullableIso(date: Date | string | null | undefined): string | null {
    if (!date) return null
    return toIso(date)
}

export function serializeLineItems(raw: unknown): LineItemDTO[] {
    if (!Array.isArray(raw)) return []
    return raw.map((entry) => {
        const item = (entry ?? {}) as Record<string, unknown>
        const quantity = Number(item.quantity ?? 0)
        const unitPrice = Number(item.unitPrice ?? 0)
        const total =
            item.total !== undefined ? Number(item.total) : quantity * unitPrice
        const productId = typeof item.productId === "string" ? item.productId : null
        return {
            description: String(item.description ?? ""),
            quantity: Number.isFinite(quantity) ? quantity : 0,
            unitPrice: Number.isFinite(unitPrice) ? unitPrice : 0,
            total: Number.isFinite(total) ? total : 0,
            productId,
        }
    })
}

export interface RawClientRow {
    id: string
    type: ClientType
    name: string
    taxId: string | null
    email: string | null
    phone: string | null
    contactName: string | null
    website: string | null
    address: string | null
    notes: string | null
    createdAt: Date
    updatedAt: Date
}

export function serializeClient(row: RawClientRow): ClientDTO {
    return {
        id: row.id,
        type: row.type,
        name: row.name,
        taxId: row.taxId,
        email: row.email,
        phone: row.phone,
        contactName: row.contactName,
        website: row.website,
        address: row.address,
        notes: row.notes,
        createdAt: toIso(row.createdAt),
        updatedAt: toIso(row.updatedAt),
    }
}

export interface RawProductRow {
    id: string
    code: string
    name: string
    description: string | null
    unitPrice: DecimalLike
    taxRate: DecimalLike
    active: boolean
    createdAt: Date
    updatedAt: Date
}

export function serializeProduct(row: RawProductRow): ProductDTO {
    const unitPrice = toNumber(row.unitPrice)
    const taxRate = toNumber(row.taxRate)

    return {
        id: row.id,
        code: row.code,
        name: row.name,
        description: row.description,
        unitPrice,
        grossPrice: grossPriceFromNet(unitPrice, taxRate),
        taxRate,
        active: row.active,
        createdAt: toIso(row.createdAt),
        updatedAt: toIso(row.updatedAt),
    }
}

export interface RawQuoteSummaryRow {
    id: string
    quoteNumber: string
    status: QuoteStatus
    total: DecimalLike
    createdAt: Date
}

export function serializeQuoteSummary(row: RawQuoteSummaryRow): QuoteSummaryDTO {
    return {
        id: row.id,
        quoteNumber: row.quoteNumber,
        status: row.status,
        total: toNumber(row.total),
        createdAt: toIso(row.createdAt),
    }
}

export interface RawQuoteRow {
    id: string
    dealId: string
    quoteNumber: string
    status: QuoteStatus
    items: unknown
    subtotal: DecimalLike
    tax: DecimalLike
    taxRate: DecimalLike
    total: DecimalLike
    validUntil: Date | null
    notes: string | null
    sentAt: Date | null
    createdAt: Date
    updatedAt: Date
    deal: {
        id: string
        title: string
        client: { id: string; name: string; type: ClientType } | null
    }
}

export function serializeQuote(row: RawQuoteRow): QuoteDTO {
    return {
        id: row.id,
        dealId: row.dealId,
        quoteNumber: row.quoteNumber,
        status: row.status,
        items: serializeLineItems(row.items),
        subtotal: toNumber(row.subtotal),
        tax: toNumber(row.tax),
        taxRate: toNumber(row.taxRate),
        total: toNumber(row.total),
        validUntil: toNullableIso(row.validUntil),
        notes: row.notes,
        sentAt: toNullableIso(row.sentAt),
        createdAt: toIso(row.createdAt),
        updatedAt: toIso(row.updatedAt),
        deal: row.deal,
    }
}

export interface RawInvoiceRow {
    id: string
    dealId: string
    quoteId: string | null
    invoiceNumber: string
    status: InvoiceStatus
    items: unknown
    subtotal: DecimalLike
    tax: DecimalLike
    taxRate: DecimalLike
    total: DecimalLike
    dueDate: Date
    paidAt: Date | null
    sentAt: Date | null
    notes: string | null
    createdAt: Date
    updatedAt: Date
    deal: {
        id: string
        title: string
        client: { id: string; name: string; type: ClientType } | null
    }
}

export function serializeInvoice(row: RawInvoiceRow): InvoiceDTO {
    return {
        id: row.id,
        dealId: row.dealId,
        quoteId: row.quoteId,
        invoiceNumber: row.invoiceNumber,
        status: row.status,
        items: serializeLineItems(row.items),
        subtotal: toNumber(row.subtotal),
        tax: toNumber(row.tax),
        taxRate: toNumber(row.taxRate),
        total: toNumber(row.total),
        dueDate: toIso(row.dueDate),
        paidAt: toNullableIso(row.paidAt),
        sentAt: toNullableIso(row.sentAt),
        notes: row.notes,
        createdAt: toIso(row.createdAt),
        updatedAt: toIso(row.updatedAt),
        deal: row.deal,
    }
}

export interface RawInteractionRow {
    id: string
    type: InteractionType
    subject: string | null
    notes: string | null
    clientId: string | null
    dealId: string | null
    interactionDate: Date
    createdAt: Date
    client: { id: string; name: string; type: ClientType } | null
    deal: { id: string; title: string } | null
}

export function serializeInteraction(row: RawInteractionRow): InteractionDTO {
    return {
        id: row.id,
        type: row.type,
        subject: row.subject,
        notes: row.notes,
        clientId: row.clientId,
        dealId: row.dealId,
        interactionDate: toIso(row.interactionDate),
        createdAt: toIso(row.createdAt),
        client: row.client,
        deal: row.deal,
    }
}

export interface RawReminderRow {
    id: string
    dealId: string
    message: string
    dueDate: Date
    completed: boolean
    completedAt: Date | null
    createdAt: Date
    updatedAt: Date
    deal: { id: string; title: string }
}

export function serializeReminder(row: RawReminderRow): ReminderDTO {
    return {
        id: row.id,
        dealId: row.dealId,
        message: row.message,
        dueDate: toIso(row.dueDate),
        completed: row.completed,
        completedAt: toNullableIso(row.completedAt),
        createdAt: toIso(row.createdAt),
        updatedAt: toIso(row.updatedAt),
        deal: row.deal,
    }
}

export interface RawDealRow {
    id: string
    title: string
    description: string | null
    value: DecimalLike
    stage: DealStage
    clientId: string | null
    expectedCloseDate: Date | null
    closedAt: Date | null
    createdAt: Date
    updatedAt: Date
    client: { id: string; name: string; type: ClientType } | null
    _count: {
        quotes: number
        invoices: number
        interactions?: number
        reminders?: number
    }
    quotes: RawQuoteSummaryRow[]
}

export function serializeDeal(row: RawDealRow): DealDTO {
    return {
        id: row.id,
        title: row.title,
        description: row.description,
        value: toNumber(row.value),
        stage: row.stage,
        clientId: row.clientId,
        expectedCloseDate: toNullableIso(row.expectedCloseDate),
        closedAt: toNullableIso(row.closedAt),
        createdAt: toIso(row.createdAt),
        updatedAt: toIso(row.updatedAt),
        client: row.client,
        _count: row._count,
        quotes: row.quotes.map(serializeQuoteSummary),
    }
}
