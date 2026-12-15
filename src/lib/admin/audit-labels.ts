const ACTION_LABELS: Record<string, string> = {
    USER_VIEWED: "Consultó el usuario",
    USER_PROMOTED: "Promovió a staff",
    USER_DEMOTED: "Revocó el rol de staff",
}

export function adminAuditActionLabel(action: string): string {
    return ACTION_LABELS[action] ?? action
}
