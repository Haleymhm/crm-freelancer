import type {
    ClientType,
    DealStage,
    InteractionType,
    InvoiceStatus,
    QuoteStatus,
} from "@prisma/client"

export interface LineItemDTO {
    description: string
    quantity: number
    unitPrice: number
    total: number
    productId: string | null
}

export interface ClientOptionDTO {
    id: string
    name: string
    type: ClientType
}

export interface ClientDTO {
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
    createdAt: string
    updatedAt: string
}

export interface ProductDTO {
    id: string
    code: string
    name: string
    description: string | null
    unitPrice: number
    grossPrice: number
    taxRate: number
    active: boolean
    createdAt: string
    updatedAt: string
}

export interface QuoteSummaryDTO {
    id: string
    quoteNumber: string
    status: QuoteStatus
    total: number
    createdAt: string
}

export interface QuoteDTO {
    id: string
    dealId: string
    quoteNumber: string
    status: QuoteStatus
    items: LineItemDTO[]
    subtotal: number
    tax: number
    taxRate: number
    total: number
    validUntil: string | null
    notes: string | null
    sentAt: string | null
    createdAt: string
    updatedAt: string
    deal: {
        id: string
        title: string
        client: ClientOptionDTO | null
    }
}

export interface InvoiceDTO {
    id: string
    dealId: string
    quoteId: string | null
    invoiceNumber: string
    status: InvoiceStatus
    items: LineItemDTO[]
    subtotal: number
    tax: number
    taxRate: number
    total: number
    dueDate: string
    paidAt: string | null
    sentAt: string | null
    notes: string | null
    createdAt: string
    updatedAt: string
    deal: {
        id: string
        title: string
        client: ClientOptionDTO | null
    }
}

export interface InteractionDTO {
    id: string
    type: InteractionType
    subject: string | null
    notes: string | null
    clientId: string | null
    dealId: string | null
    interactionDate: string
    createdAt: string
    client: ClientOptionDTO | null
    deal: { id: string; title: string } | null
}

export interface ReminderDTO {
    id: string
    dealId: string
    message: string
    dueDate: string
    completed: boolean
    completedAt: string | null
    createdAt: string
    updatedAt: string
    deal: { id: string; title: string }
}

export interface DealDTO {
    id: string
    title: string
    description: string | null
    value: number
    stage: DealStage
    clientId: string | null
    expectedCloseDate: string | null
    closedAt: string | null
    createdAt: string
    updatedAt: string
    client: ClientOptionDTO | null
    _count: {
        quotes: number
        invoices: number
        interactions?: number
        reminders?: number
    }
    quotes: QuoteSummaryDTO[]
}

export interface DealDetailDTO {
    id: string
    title: string
    description: string | null
    value: number
    stage: DealStage
    clientId: string | null
    expectedCloseDate: string | null
    closedAt: string | null
    createdAt: string
    updatedAt: string
    client: ClientOptionDTO | null
    quotes: QuoteDTO[]
    invoices: InvoiceDTO[]
    interactions: InteractionDTO[]
    reminders: ReminderDTO[]
}

export interface ClientDetailDTO {
    client: ClientDTO
    deals: {
        id: string
        title: string
        value: number
        stage: DealStage
        expectedCloseDate: string | null
        createdAt: string
        _count: { quotes: number; invoices: number }
    }[]
    quotes: QuoteDTO[]
    invoices: InvoiceDTO[]
    interactions: InteractionDTO[]
}

export interface PaginatedResult<T> {
    items: T[]
    nextCursor: string | null
    total: number
}
