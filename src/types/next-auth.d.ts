import type { UserRole } from "@prisma/client"
import type { DefaultSession } from "next-auth"

export interface ImpersonationSessionInfo {
    id: string
    actorId: string
    actorEmail: string
    targetId: string
    targetEmail: string
    targetName: string | null
    reason: string
    startedAt: number
    expiresAt: number
}

declare module "next-auth" {
    interface Session {
        user: {
            id: string
            role: UserRole
            workspaceId?: string | null
        } & DefaultSession["user"]
        impersonation?: ImpersonationSessionInfo | null
    }

    interface User {
        role?: UserRole
    }
}

declare module "next-auth/jwt" {
    interface JWT {
        id?: string
        role?: UserRole
        tokenVersion?: number
        versionCheckedAt?: number
        workspaceId?: string | null
        impersonation?: ImpersonationSessionInfo | null
    }
}