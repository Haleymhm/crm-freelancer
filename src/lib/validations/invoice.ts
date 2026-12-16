import * as z from "zod"

const isoDateSchema = z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Formato de fecha inválido (YYYY-MM-DD)")
    .refine((value) => !Number.isNaN(Date.parse(value)), "Fecha inválida")

export const invoiceItemSchema = z.object({
    description: z.string().trim().min(1, "La descripción es requerida").max(500),
    quantity: z.number().finite().positive("La cantidad debe ser mayor a 0").max(1_000_000),
    unitPrice: z
        .number()
        .finite()
        .int("El precio unitario debe ser un monto entero en pesos")
        .positive("El precio unitario debe ser mayor a 0")
        .max(99_999_999, "El precio unitario excede el máximo permitido"),
    total: z
        .number()
        .finite()
        .int("El total debe ser un monto entero en pesos")
        .nonnegative(),
})

export const createInvoiceSchema = z.object({
    dealId: z.string().trim().min(1, "Debes seleccionar un deal").max(100),
    quoteId: z.string().trim().max(100).nullable().optional().or(z.literal("")),
    items: z.array(invoiceItemSchema).min(1, "Agrega al menos un ítem").max(50, "Máximo 50 ítems"),
    taxRate: z.number().finite().min(0).max(100).optional().default(19),
    dueDate: isoDateSchema,
    notes: z.string().trim().max(5000).optional().or(z.literal("")),
    // Las facturas solo pueden crearse pendientes; el paso a PAGADA/VENCIDA/
    // CANCELADA se hace con PATCH y transiciones validadas (R-10).
    status: z.literal("PENDIENTE").optional().default("PENDIENTE"),
})

export const updateInvoiceSchema = createInvoiceSchema.partial()

export type InvoiceItem = z.infer<typeof invoiceItemSchema>
export type CreateInvoiceData = z.infer<typeof createInvoiceSchema>
export type UpdateInvoiceData = z.infer<typeof updateInvoiceSchema>
