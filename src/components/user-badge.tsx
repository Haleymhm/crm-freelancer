import type { UserRole } from "@prisma/client"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"

interface UserBadgeProps {
    name?: string | null
    email?: string | null
    role: UserRole
    compact?: boolean
    className?: string
}

function getInitials(name: string, email?: string | null): string {
    const source = name.trim() || email?.split("@")[0] || "?"
    const parts = source.split(/\s+/).filter(Boolean)
    if (parts.length >= 2) {
        return `${parts[0][0]}${parts[1][0]}`.toUpperCase()
    }
    return source.slice(0, 2).toUpperCase()
}

/** Muestra el nombre y el rol de la sesión actual en la cabecera. */
export function UserBadge({
    name,
    email,
    role,
    compact = false,
    className,
}: UserBadgeProps) {
    const displayName = name?.trim() || email?.split("@")[0] || "Usuario"
    const roleLabel = role === "STAFF" ? "Staff" : "Usuario"

    return (
        <div
            className={cn("flex min-w-0 items-center gap-2.5", className)}
            title={email ?? displayName}
        >
            <Avatar className={compact ? "h-8 w-8" : "h-9 w-9"}>
                <AvatarFallback className="text-xs font-semibold">
                    {getInitials(displayName, email)}
                </AvatarFallback>
            </Avatar>
            <div className="min-w-0 leading-tight">
                <p
                    className={cn(
                        "truncate font-medium",
                        compact ? "max-w-[7rem] text-xs" : "max-w-[12rem] text-sm"
                    )}
                >
                    {displayName}
                </p>
                <Badge
                    variant={role === "STAFF" ? "default" : "secondary"}
                    className="mt-0.5 px-1.5 py-0 text-[10px]"
                >
                    {roleLabel}
                </Badge>
            </div>
        </div>
    )
}
