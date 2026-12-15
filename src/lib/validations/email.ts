import * as z from "zod"

const noNewlines = (value: string) => !/[\r\n]/.test(value)

export const emailRecipientSchema = z
    .string()
    .trim()
    .toLowerCase()
    .email("Debe ser un correo electrónico válido")
    .max(254, "El correo es demasiado largo")

const emailSubjectSchema = z
    .string()
    .trim()
    .min(1, "El asunto es requerido")
    .max(200, "El asunto admite máximo 200 caracteres")
    .refine(noNewlines, "El asunto no puede contener saltos de línea")

const emailMessageSchema = z
    .string()
    .trim()
    .max(5000, "El mensaje admite máximo 5000 caracteres")

const optionalId = z
    .string()
    .trim()
    .max(100)
    .optional()
    .or(z.literal(""))
    .or(z.literal("none"))

export const manualEmailSchema = z.object({
    to: emailRecipientSchema,
    subject: emailSubjectSchema,
    message: emailMessageSchema.min(1, "El mensaje es requerido"),
    clientId: optionalId,
    dealId: optionalId,
})

export const documentEmailSchema = z.object({
    to: emailRecipientSchema.optional().or(z.literal("")),
    subject: emailSubjectSchema.optional().or(z.literal("")),
    message: emailMessageSchema.optional().or(z.literal("")),
})

export type ManualEmailData = z.infer<typeof manualEmailSchema>
export type DocumentEmailData = z.infer<typeof documentEmailSchema>
