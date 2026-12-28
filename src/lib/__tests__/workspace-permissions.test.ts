import { describe, expect, it } from "vitest"
import {
    WORKSPACE_PERMISSIONS,
    can,
    canChangeMemberRole,
    canInviteRole,
    canRemoveMember,
    canTransferOwnership,
    countOwners,
    isLastOwner,
    isWorkspaceRole,
    roleLabel,
    type WorkspaceRole,
} from "@/lib/workspaces/permissions"

describe("matriz de permisos", () => {
    it("OWNER tiene todos los permisos", () => {
        for (const permission of WORKSPACE_PERMISSIONS) {
            expect(can("OWNER", permission)).toBe(true)
        }
    })

    it("ADMIN gestiona equipo y datos, pero no transfiere la propiedad", () => {
        expect(can("ADMIN", "team.invite")).toBe(true)
        expect(can("ADMIN", "team.manageRoles")).toBe(true)
        expect(can("ADMIN", "team.removeMembers")).toBe(true)
        expect(can("ADMIN", "workspace.update")).toBe(true)
        expect(can("ADMIN", "emailConfig.manage")).toBe(true)
        expect(can("ADMIN", "crm.read")).toBe(true)
        expect(can("ADMIN", "crm.write")).toBe(true)
        expect(can("ADMIN", "team.transferOwnership")).toBe(false)
    })

    it("MEMBER usa el CRM y ve el equipo, sin gestionarlo", () => {
        expect(can("MEMBER", "crm.read")).toBe(true)
        expect(can("MEMBER", "crm.write")).toBe(true)
        expect(can("MEMBER", "team.view")).toBe(true)
        expect(can("MEMBER", "team.invite")).toBe(false)
        expect(can("MEMBER", "team.manageRoles")).toBe(false)
        expect(can("MEMBER", "team.removeMembers")).toBe(false)
        expect(can("MEMBER", "team.transferOwnership")).toBe(false)
        expect(can("MEMBER", "workspace.update")).toBe(false)
        expect(can("MEMBER", "emailConfig.manage")).toBe(false)
    })

    it("reconoce roles válidos y descarta cualquier otro valor", () => {
        expect(isWorkspaceRole("OWNER")).toBe(true)
        expect(isWorkspaceRole("ADMIN")).toBe(true)
        expect(isWorkspaceRole("MEMBER")).toBe(true)
        expect(isWorkspaceRole("SUPERADMIN")).toBe(false)
        expect(isWorkspaceRole(null)).toBe(false)
    })

    it("etiqueta los roles en español", () => {
        expect(roleLabel("OWNER")).toBe("Propietario")
        expect(roleLabel("ADMIN")).toBe("Administrador")
        expect(roleLabel("MEMBER")).toBe("Miembro")
    })
})

describe("canInviteRole", () => {
    it("OWNER puede invitar como ADMIN o MEMBER, nunca como OWNER", () => {
        expect(canInviteRole("OWNER", "ADMIN")).toBe(true)
        expect(canInviteRole("OWNER", "MEMBER")).toBe(true)
        expect(canInviteRole("OWNER", "OWNER")).toBe(false)
    })

    it("ADMIN solo invita como MEMBER", () => {
        expect(canInviteRole("ADMIN", "MEMBER")).toBe(true)
        expect(canInviteRole("ADMIN", "ADMIN")).toBe(false)
        expect(canInviteRole("ADMIN", "OWNER")).toBe(false)
    })

    it("MEMBER no invita", () => {
        expect(canInviteRole("MEMBER", "MEMBER")).toBe(false)
        expect(canInviteRole("MEMBER", "ADMIN")).toBe(false)
    })
})

describe("canChangeMemberRole", () => {
    const base = {
        actorUserId: "u-actor",
        targetUserId: "u-target",
        currentRole: "MEMBER" as WorkspaceRole,
        nextRole: "ADMIN" as WorkspaceRole,
    }

    it("OWNER cambia entre ADMIN y MEMBER", () => {
        expect(
            canChangeMemberRole({ ...base, actorRole: "OWNER" })
        ).toBe(true)
        expect(
            canChangeMemberRole({
                ...base,
                actorRole: "OWNER",
                currentRole: "ADMIN",
                nextRole: "MEMBER",
            })
        ).toBe(true)
    })

    it("nadie cambia su propio rol ni toca al OWNER", () => {
        expect(
            canChangeMemberRole({
                ...base,
                actorRole: "OWNER",
                targetUserId: "u-actor",
            })
        ).toBe(false)
        expect(
            canChangeMemberRole({
                ...base,
                actorRole: "OWNER",
                currentRole: "OWNER",
                nextRole: "MEMBER",
            })
        ).toBe(false)
        expect(
            canChangeMemberRole({
                ...base,
                actorRole: "OWNER",
                nextRole: "OWNER",
            })
        ).toBe(false)
    })

    it("ADMIN solo gestiona MEMBER y no toca a otro ADMIN", () => {
        expect(
            canChangeMemberRole({ ...base, actorRole: "ADMIN" })
        ).toBe(true)
        expect(
            canChangeMemberRole({
                ...base,
                actorRole: "ADMIN",
                currentRole: "ADMIN",
                nextRole: "MEMBER",
            })
        ).toBe(false)
    })

    it("MEMBER no cambia roles", () => {
        expect(
            canChangeMemberRole({ ...base, actorRole: "MEMBER" })
        ).toBe(false)
    })
})

describe("canRemoveMember", () => {
    const base = {
        actorUserId: "u-actor",
        targetUserId: "u-target",
        targetRole: "MEMBER" as WorkspaceRole,
    }

    it("OWNER expulsa ADMIN y MEMBER", () => {
        expect(canRemoveMember({ ...base, actorRole: "OWNER" })).toBe(true)
        expect(
            canRemoveMember({ ...base, actorRole: "OWNER", targetRole: "ADMIN" })
        ).toBe(true)
    })

    it("ADMIN solo expulsa MEMBER", () => {
        expect(canRemoveMember({ ...base, actorRole: "ADMIN" })).toBe(true)
        expect(
            canRemoveMember({ ...base, actorRole: "ADMIN", targetRole: "ADMIN" })
        ).toBe(false)
        expect(
            canRemoveMember({ ...base, actorRole: "ADMIN", targetRole: "OWNER" })
        ).toBe(false)
    })

    it("nadie expulsa al OWNER ni a sí mismo", () => {
        expect(
            canRemoveMember({ ...base, actorRole: "OWNER", targetRole: "OWNER" })
        ).toBe(false)
        expect(
            canRemoveMember({
                ...base,
                actorRole: "OWNER",
                targetUserId: "u-actor",
            })
        ).toBe(false)
    })

    it("MEMBER no expulsa", () => {
        expect(canRemoveMember({ ...base, actorRole: "MEMBER" })).toBe(false)
    })
})

describe("canTransferOwnership", () => {
    const base = {
        actorUserId: "u-owner",
        targetUserId: "u-target",
        targetRole: "ADMIN" as WorkspaceRole,
        ownerCount: 1,
    }

    it("solo OWNER transfiere a otro miembro no propietario", () => {
        expect(
            canTransferOwnership({ ...base, actorRole: "OWNER" })
        ).toBe(true)
        expect(
            canTransferOwnership({
                ...base,
                actorRole: "OWNER",
                targetRole: "MEMBER",
            })
        ).toBe(true)
        expect(
            canTransferOwnership({ ...base, actorRole: "ADMIN" })
        ).toBe(false)
        expect(
            canTransferOwnership({ ...base, actorRole: "MEMBER" })
        ).toBe(false)
    })

    it("no transfiere a sí mismo, a otro OWNER ni sin propietario", () => {
        expect(
            canTransferOwnership({
                ...base,
                actorRole: "OWNER",
                targetUserId: "u-owner",
            })
        ).toBe(false)
        expect(
            canTransferOwnership({
                ...base,
                actorRole: "OWNER",
                targetRole: "OWNER",
            })
        ).toBe(false)
        expect(
            canTransferOwnership({ ...base, actorRole: "OWNER", ownerCount: 0 })
        ).toBe(false)
    })
})

describe("invariantes de propietario", () => {
    const members = [
        { userId: "u1", role: "OWNER" as WorkspaceRole },
        { userId: "u2", role: "ADMIN" as WorkspaceRole },
        { userId: "u3", role: "MEMBER" as WorkspaceRole },
    ]

    it("cuenta propietarios", () => {
        expect(countOwners(members)).toBe(1)
        expect(
            countOwners([
                ...members,
                { userId: "u4", role: "OWNER" as WorkspaceRole },
            ])
        ).toBe(2)
    })

    it("detecta al último propietario", () => {
        expect(isLastOwner(members, "u1")).toBe(true)
        expect(isLastOwner(members, "u2")).toBe(false)
        expect(
            isLastOwner(
                [...members, { userId: "u4", role: "OWNER" as WorkspaceRole }],
                "u1"
            )
        ).toBe(false)
    })
})
