import { z } from "zod"

export const adminActionSchema = z.discriminatedUnion("action", [
    z.object({
        action: z.literal("SUSPENDER"),
        reason: z.string().trim().max(500).optional(),
    }),
    z.object({ action: z.literal("REACTIVAR") }),
    z.object({ action: z.literal("REVOCAR_SESIONES") }),
    z.object({ action: z.literal("REENVIAR_VERIFICACION") }),
    z.object({ action: z.literal("GENERAR_RESET") }),
    z.object({
        action: z.literal("AGREGAR_NOTA"),
        body: z
            .string()
            .trim()
            .min(3, "La nota debe tener al menos 3 caracteres")
            .max(2000, "La nota no puede superar los 2000 caracteres"),
    }),
])

export type AdminActionInput = z.infer<typeof adminActionSchema>
