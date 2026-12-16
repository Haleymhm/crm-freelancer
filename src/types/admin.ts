import type { UserRole } from "@prisma/client"

export interface AdminUserCounts {
    clients: number
    deals: number
    quotes: number
    invoices: number
    products: number
}

export interface AdminUserDTO {
    id: string
    email: string
    name: string | null
    role: UserRole
    emailVerified: boolean
    lastLoginAt: string | null
    suspendedAt: string | null
    suspensionReason: string | null
    createdAt: string
    counts: AdminUserCounts
}

export interface AdminOverviewDTO {
    totalUsers: number
    verifiedUsers: number
    activeUsersLast7Days: number
    staffUsers: number
    newUsersThisMonth: number
    totalQuotes: number
    totalInvoices: number
}

export interface AdminUserNoteDTO {
    id: string
    body: string
    authorEmail: string
    createdAt: string
}

export interface AdminAuditEntryDTO {
    id: string
    action: string
    actorEmail: string
    targetEmail: string | null
    ip: string | null
    createdAt: string
}
