import * as z from "zod"

const optionalCodeSchema = z.preprocess(
    (value) => (typeof value === "string" ? value.trim().toUpperCase() : value),
    z.union([z.literal(""), z.string().min(1, "El código es requerido").max(50)])
)

const descriptionSchema = z.string().trim().max(2000, "La descripción es demasiado larga")

export const productSchema = z.object({
    code: optionalCodeSchema.optional(),
    name: z.string().trim().min(1, "El nombre es requerido").max(200),
    description: descriptionSchema.optional().or(z.literal("")),
    unitPrice: z
        .number()
        .finite("El precio debe ser un número válido")
        .int("El precio debe ser un monto entero en pesos")
        .positive("El precio debe ser mayor a 0")
        .max(99_999_999, "El precio excede el máximo permitido"),
    taxRate: z.number().finite().min(0).max(100).optional().default(19),
    priceMode: z.enum(["NET", "GROSS"]).optional().default("NET"),
    active: z.boolean().optional().default(true),
})

export const updateProductSchema = productSchema.partial()

export type ProductFormData = z.infer<typeof productSchema>
export type UpdateProductData = z.infer<typeof updateProductSchema>
