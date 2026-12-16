import { describe, expect, it } from "vitest"
import {
    INVITATION_TTL_MS,
    INVITATION_TOKEN_MAX_LENGTH,
    INVITATION_TOKEN_MIN_LENGTH,
    createInvitationToken,
    hashInvitationToken,
    isInvitationTokenShape,
    normalizeEmail,
} from "@/lib/workspaces/invitation-token"
import {
    canAcceptInvitation,
    invitationStatus,
    validateNewInvitation,
} from "@/lib/workspaces/invitation-rules"

const NOW = new Date("2026-12-16T12:00:00.000Z").getTime()
const FUTURE = new Date(NOW + 60_000)
const PAST = new Date(NOW - 60_000)

describe("token de invitación", () => {
    it("genera un token aleatorio largo y guarda solo su hash", () => {
        const generated = createInvitationToken(NOW)
        expect(generated.token).toMatch(/^[0-9a-f]{64}$/)
        expect(generated.tokenHash).toMatch(/^[0-9a-f]{64}$/)
        expect(generated.tokenHash).not.toBe(generated.token)
        expect(generated.tokenHash).toBe(hashInvitationToken(generated.token))
    })

    it("caduca a los 7 días", () => {
        const generated = createInvitationToken(NOW)
        expect(INVITATION_TTL_MS).toBe(7 * 24 * 60 * 60 * 1000)
        expect(generated.expiresAt.getTime()).toBe(NOW + INVITATION_TTL_MS)
    })

    it("dos tokens seguidos son distintos", () => {
        expect(createInvitationToken().token).not.toBe(createInvitationToken().token)
    })

    it("rechaza formas imposibles antes de consultar la base", () => {
        const token = "a".repeat(64)
        expect(isInvitationTokenShape(token)).toBe(true)
        expect(isInvitationTokenShape("a".repeat(INVITATION_TOKEN_MIN_LENGTH))).toBe(true)
        expect(
            isInvitationTokenShape("a".repeat(INVITATION_TOKEN_MAX_LENGTH))
        ).toBe(true)
        expect(isInvitationTokenShape("a".repeat(INVITATION_TOKEN_MIN_LENGTH - 1))).toBe(false)
        expect(isInvitationTokenShape("a".repeat(INVITATION_TOKEN_MAX_LENGTH + 1))).toBe(false)
        expect(isInvitationTokenShape(null)).toBe(false)
        expect(isInvitationTokenShape(undefined)).toBe(false)
        expect(isInvitationTokenShape("")).toBe(false)
    })

    it("normaliza correos a minúsculas y sin espacios", () => {
        expect(normalizeEmail("  Persona@Empresa.CL ")).toBe("persona@empresa.cl")
    })
})

describe("invitationStatus", () => {
    const base = { email: "persona@empresa.cl", role: "MEMBER" as const }

    it("está pendiente antes de caducar", () => {
        expect(invitationStatus({ ...base, expiresAt: FUTURE }, NOW)).toBe("PENDING")
    })

    it("caduca al llegar la hora límite", () => {
        expect(invitationStatus({ ...base, expiresAt: new Date(NOW) }, NOW)).toBe("EXPIRED")
        expect(invitationStatus({ ...base, expiresAt: PAST }, NOW)).toBe("EXPIRED")
    })

    it("aceptada manda sobre revocada o caducada", () => {
        expect(
            invitationStatus(
                { ...base, expiresAt: PAST, acceptedAt: new Date(NOW), revokedAt: new Date(NOW) },
                NOW
            )
        ).toBe("ACCEPTED")
    })

    it("revocada no es aceptable aunque no haya caducado", () => {
        expect(
            invitationStatus(
                { ...base, expiresAt: FUTURE, revokedAt: new Date(NOW) },
                NOW
            )
        ).toBe("REVOKED")
    })
})

describe("validateNewInvitation", () => {
    const base = {
        actorRole: "OWNER" as const,
        email: "Persona@Empresa.cl",
        targetRole: "MEMBER" as const,
        memberEmails: [],
        pendingInvitations: [],
        now: NOW,
    }

    it("acepta una invitación nueva", () => {
        expect(validateNewInvitation(base)).toEqual({ ok: true })
    })

    it("rechaza un rol que el actor no puede asignar", () => {
        expect(
            validateNewInvitation({ ...base, actorRole: "ADMIN", targetRole: "ADMIN" })
        ).toEqual({ ok: false, reason: "ROLE_NOT_ALLOWED" })
        expect(
            validateNewInvitation({ ...base, actorRole: "ADMIN", targetRole: "MEMBER" })
        ).toEqual({ ok: true })
        expect(
            validateNewInvitation({ ...base, actorRole: "MEMBER" })
        ).toEqual({ ok: false, reason: "ROLE_NOT_ALLOWED" })
        expect(
            validateNewInvitation({ ...base, targetRole: "OWNER" })
        ).toEqual({ ok: false, reason: "ROLE_NOT_ALLOWED" })
    })

    it("no invita a quien ya es miembro (sin distinguir mayúsculas)", () => {
        expect(
            validateNewInvitation({
                ...base,
                memberEmails: ["  persona@empresa.cl "],
            })
        ).toEqual({ ok: false, reason: "ALREADY_MEMBER" })
    })

    it("no duplica una invitación pendiente", () => {
        expect(
            validateNewInvitation({
                ...base,
                pendingInvitations: [
                    {
                        email: "PERSONA@empresa.cl",
                        role: "MEMBER",
                        expiresAt: FUTURE,
                    },
                ],
            })
        ).toEqual({ ok: false, reason: "ALREADY_INVITED" })
    })

    it("permite reinvitar si la anterior caducó o se revocó", () => {
        expect(
            validateNewInvitation({
                ...base,
                pendingInvitations: [
                    { email: base.email, role: "MEMBER", expiresAt: PAST },
                    { email: base.email, role: "MEMBER", expiresAt: FUTURE, revokedAt: new Date(NOW) },
                ],
            })
        ).toEqual({ ok: true })
    })
})

describe("canAcceptInvitation", () => {
    const base = {
        invitation: {
            email: "Persona@Empresa.cl",
            role: "MEMBER" as const,
            expiresAt: FUTURE,
        },
        userEmail: "persona@empresa.cl",
        now: NOW,
    }

    it("acepta a la cuenta con el mismo correo", () => {
        expect(canAcceptInvitation(base)).toEqual({ ok: true })
    })

    it("rechaza otra cuenta", () => {
        expect(
            canAcceptInvitation({ ...base, userEmail: "otra@empresa.cl" })
        ).toEqual({ ok: false, reason: "EMAIL_MISMATCH" })
    })

    it("rechaza invitaciones caducadas, revocadas o ya usadas", () => {
        expect(
            canAcceptInvitation({
                ...base,
                invitation: { ...base.invitation, expiresAt: PAST },
            })
        ).toEqual({ ok: false, reason: "EXPIRED" })
        expect(
            canAcceptInvitation({
                ...base,
                invitation: {
                    ...base.invitation,
                    revokedAt: new Date(NOW),
                },
            })
        ).toEqual({ ok: false, reason: "REVOKED" })
        expect(
            canAcceptInvitation({
                ...base,
                invitation: {
                    ...base.invitation,
                    acceptedAt: new Date(NOW),
                },
            })
        ).toEqual({ ok: false, reason: "ACCEPTED" })
    })
})
