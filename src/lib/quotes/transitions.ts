import type { DealStage, QuoteStatus } from "@prisma/client"

export const QUOTE_STATUSES = [
    "BORRADOR",
    "ENVIADA",
    "ACEPTADA",
    "RECHAZADA",
] as const satisfies readonly QuoteStatus[]

/**
 * Transiciones permitidas de una cotización. Una vez aceptada o rechazada,
 * la cotización queda cerrada.
 */
export const ALLOWED_QUOTE_TRANSITIONS: Record<QuoteStatus, readonly QuoteStatus[]> = {
    BORRADOR: ["ENVIADA", "RECHAZADA"],
    ENVIADA: ["ACEPTADA", "RECHAZADA"],
    ACEPTADA: [],
    RECHAZADA: [],
}

export function isAllowedQuoteTransition(from: QuoteStatus, to: QuoteStatus): boolean {
    return ALLOWED_QUOTE_TRANSITIONS[from].includes(to)
}

const CLOSED_STAGES: readonly DealStage[] = ["CERRADO_GANADO", "CERRADO_PERDIDO"]

export function isClosedDealStage(stage: DealStage): boolean {
    return CLOSED_STAGES.includes(stage)
}

export type DealQuoteSync = {
    stage: DealStage
    closedAt: Date | null
}

/**
 * Calcula cómo debe quedar la etapa del deal al cambiar el estado de una
 * cotización. Devuelve null si el deal no debe modificarse.
 *
 * Reglas:
 * - ENVIADA solo avanza deals en PROSPECTO o CONTACTADO; nunca retrocede
 *   deals que ya están en NEGOCIACION o cerrados.
 * - ACEPTADA cierra como ganado y RECHAZADA cierra como perdido, pero no se
 *   pisa un deal que ya está en una etapa terminal.
 */
export function syncDealStageForQuote(
    quoteStatus: QuoteStatus,
    currentStage: DealStage,
    now: Date = new Date()
): DealQuoteSync | null {
    if (isClosedDealStage(currentStage)) return null

    switch (quoteStatus) {
        case "ENVIADA":
            if (currentStage !== "PROSPECTO" && currentStage !== "CONTACTADO") return null
            return { stage: "PROPUESTA_ENVIADA", closedAt: null }
        case "ACEPTADA":
            return { stage: "CERRADO_GANADO", closedAt: now }
        case "RECHAZADA":
            return { stage: "CERRADO_PERDIDO", closedAt: now }
        default:
            return null
    }
}
