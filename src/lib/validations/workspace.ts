import { z } from "zod"

export const inviteMemberSchema = z.object({
    email: z
        .string()
        .trim()
        .toLowerCase()
        .email("Debe ser un correo electrónico válido")
        .max(254),
    role: z.enum(["ADMIN", "MEMBER"], {
        errorMap: () => ({ message: "Rol inválido" }),
    }),
})

export type InviteMemberInput = z.infer<typeof inviteMemberSchema>

export const invitationActionSchema = z.discriminatedUnion("action", [
    z.object({ action: z.literal("REENVIAR") }),
    z.object({ action: z.literal("REVOCAR") }),
])

export type InvitationActionInput = z.infer<typeof invitationActionSchema>

export const changeMemberRoleSchema = z.object({
    role: z.enum(["ADMIN", "MEMBER"], {
        errorMap: () => ({ message: "Rol inválido" }),
    }),
})

export const transferOwnershipSchema = z.object({
    membershipId: z.string().trim().min(1, "Miembro inválido").max(100),
})
