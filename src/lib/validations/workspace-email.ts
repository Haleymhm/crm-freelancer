import { z } from "zod"
import { ALLOWED_SMTP_PORTS } from "@/lib/email/smtp-validation"

const noNewlines = (value: string) => !/[\r\n]/.test(value)

const fromEmailSchema = z
    .string()
    .trim()
    .toLowerCase()
    .email("Debe ser un correo electrónico válido")
    .max(254, "El correo es demasiado largo")

const optionalEmailSchema = z
    .string()
    .trim()
    .toLowerCase()
    .email("Debe ser un correo electrónico válido")
    .max(254, "El correo es demasiado largo")
    .optional()
    .or(z.literal(""))
    .nullable()

const fromNameSchema = z
    .string()
    .trim()
    .max(100, "El nombre visible admite máximo 100 caracteres")
    .refine(noNewlines, "El nombre visible no puede contener saltos de línea")
    .optional()
    .or(z.literal(""))
    .nullable()

const secretSchema = z
    .string()
    .max(500, "El secreto es demasiado largo")
    .refine(noNewlines, "El secreto no puede contener saltos de línea")
    .optional()
    .or(z.literal(""))

const commonFields = {
    fromEmail: fromEmailSchema,
    fromName: fromNameSchema,
    replyTo: optionalEmailSchema,
}

export const resendWorkspaceEmailSchema = z.object({
    provider: z.literal("RESEND"),
    ...commonFields,
    apiKey: secretSchema,
    webhookSecret: z
        .string()
        .trim()
        .max(500, "El secreto del webhook es demasiado largo")
        .refine(noNewlines, "El secreto del webhook no puede contener saltos de línea")
        .refine(
            (value) => value === "" || value.startsWith("whsec_"),
            "El secreto del webhook debe empezar con whsec_"
        )
        .optional()
        .or(z.literal("")),
})

export const gmailWorkspaceEmailSchema = z.object({
    provider: z.literal("GMAIL_SMTP"),
    ...commonFields,
    appPassword: secretSchema,
})

const smtpHostSchema = z
    .string()
    .trim()
    .toLowerCase()
    .min(1, "El servidor SMTP es obligatorio")
    .max(253, "El servidor SMTP es demasiado largo")

const smtpUserSchema = z
    .string()
    .trim()
    .max(254, "El usuario SMTP es demasiado largo")
    .refine(noNewlines, "El usuario SMTP no puede contener saltos de línea")
    .optional()
    .or(z.literal(""))
    .nullable()

export const smtpWorkspaceEmailSchema = z.object({
    provider: z.literal("SMTP"),
    ...commonFields,
    host: smtpHostSchema,
    port: z
        .number({ invalid_type_error: "El puerto SMTP debe ser un número" })
        .int("El puerto SMTP debe ser un número entero")
        .refine(
            (port) => (ALLOWED_SMTP_PORTS as readonly number[]).includes(port),
            "Puerto SMTP no permitido. Usa 25, 465, 587 o 2525."
        ),
    secure: z.boolean({
        invalid_type_error: "El campo TLS debe ser booleano",
    }),
    user: smtpUserSchema,
    password: secretSchema,
})

export const workspaceEmailConfigSchema = z.discriminatedUnion("provider", [
    resendWorkspaceEmailSchema,
    gmailWorkspaceEmailSchema,
    smtpWorkspaceEmailSchema,
])

export type WorkspaceEmailConfigInput = z.infer<typeof workspaceEmailConfigSchema>
