const ACTION_LABELS: Record<string, string> = {
    USER_VIEWED: "Consultó el usuario",
    USER_PROMOTED: "Promovió a staff",
    USER_DEMOTED: "Revocó el rol de staff",
    USER_SUSPENDED: "Suspendió la cuenta",
    USER_REACTIVATED: "Reactivó la cuenta",
    SESSIONS_REVOKED: "Revocó las sesiones",
    VERIFICATION_RESENT: "Reenvió la verificación",
    PASSWORD_RESET_LINK: "Generó un enlace de restablecimiento",
    NOTE_ADDED: "Agregó una nota interna",
}

export function adminAuditActionLabel(action: string): string {
    return ACTION_LABELS[action] ?? action
}
