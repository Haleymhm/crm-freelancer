import {
    canInviteRole,
    type WorkspaceRole,
} from "./permissions"
import { normalizeEmail } from "./invitation-token"

/**
 * Reglas puras de invitaciones. Se separan del servicio para poder probar
 * todos los casos límite sin base de datos ni envío de correo.
 */

export type InvitationStatus = "PENDING" | "ACCEPTED" | "REVOKED" | "EXPIRED"

export interface InvitationLike {
    email: string
    role: WorkspaceRole
    expiresAt: Date | string
    acceptedAt?: Date | string | null
    revokedAt?: Date | string | null
}

function time(value: Date | string): number {
    return value instanceof Date ? value.getTime() : new Date(value).getTime()
}

export function invitationStatus(
    invitation: InvitationLike,
    now: Date | number = Date.now()
): InvitationStatus {
    const current = now instanceof Date ? now.getTime() : now
    if (invitation.acceptedAt) return "ACCEPTED"
    if (invitation.revokedAt) return "REVOKED"
    if (time(invitation.expiresAt) <= current) return "EXPIRED"
    return "PENDING"
}

export type InvitationRejection =
    | "ROLE_NOT_ALLOWED"
    | "ALREADY_MEMBER"
    | "ALREADY_INVITED"
    | "EXPIRED"
    | "REVOKED"
    | "ACCEPTED"
    | "EMAIL_MISMATCH"

export type InvitationCheck = { ok: true } | { ok: false; reason: InvitationRejection }

export interface NewInvitationInput {
    actorRole: WorkspaceRole
    email: string
    targetRole: WorkspaceRole
    memberEmails: string[]
    pendingInvitations: InvitationLike[]
    now?: Date | number
}

/**
 * Valida una invitación nueva: el actor puede asignar ese rol, el correo no
 * pertenece ya al workspace y no hay otra invitación pendiente para él.
 */
export function validateNewInvitation({
    actorRole,
    email,
    targetRole,
    memberEmails,
    pendingInvitations,
    now = Date.now(),
}: NewInvitationInput): InvitationCheck {
    if (!canInviteRole(actorRole, targetRole)) {
        return { ok: false, reason: "ROLE_NOT_ALLOWED" }
    }

    const normalized = normalizeEmail(email)

    if (memberEmails.some((member) => normalizeEmail(member) === normalized)) {
        return { ok: false, reason: "ALREADY_MEMBER" }
    }

    const alreadyPending = pendingInvitations.some(
        (invitation) =>
            normalizeEmail(invitation.email) === normalized &&
            invitationStatus(invitation, now) === "PENDING"
    )
    if (alreadyPending) {
        return { ok: false, reason: "ALREADY_INVITED" }
    }

    return { ok: true }
}

export interface AcceptInvitationInput {
    invitation: InvitationLike
    userEmail: string
    now?: Date | number
}

/**
 * Comprueba que la invitación se puede aceptar: sigue pendiente y el correo de
 * la cuenta coincide con el invitado.
 */
export function canAcceptInvitation({
    invitation,
    userEmail,
    now = Date.now(),
}: AcceptInvitationInput): InvitationCheck {
    const status = invitationStatus(invitation, now)
    if (status === "EXPIRED") return { ok: false, reason: "EXPIRED" }
    if (status === "REVOKED") return { ok: false, reason: "REVOKED" }
    if (status === "ACCEPTED") return { ok: false, reason: "ACCEPTED" }

    if (normalizeEmail(invitation.email) !== normalizeEmail(userEmail)) {
        return { ok: false, reason: "EMAIL_MISMATCH" }
    }

    return { ok: true }
}

export const INVITATION_REJECTION_MESSAGES: Record<InvitationRejection, string> = {
    ROLE_NOT_ALLOWED: "No puedes invitar con ese rol.",
    ALREADY_MEMBER: "Ese correo ya pertenece al workspace.",
    ALREADY_INVITED: "Ya hay una invitación pendiente para ese correo.",
    EXPIRED: "La invitación expiró. Pide que te envíen una nueva.",
    REVOKED: "La invitación fue revocada.",
    ACCEPTED: "La invitación ya fue utilizada.",
    EMAIL_MISMATCH:
        "Esta invitación es para otro correo. Inicia sesión con la cuenta invitada.",
}
