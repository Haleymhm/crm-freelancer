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
    IMPERSONATION_STARTED: "Inició una impersonación",
    IMPERSONATION_ENDED: "Finalizó la impersonación",
    IMPERSONATION_EXPIRED: "La impersonación expiró",
    EMAIL_QUOTA_EXCEEDED: "Suspendió la cuenta por cuota de correo",
    PLAN_CHANGED: "Cambió el plan del workspace",
}

export function adminAuditActionLabel(action: string): string {
    return ACTION_LABELS[action] ?? action
}
