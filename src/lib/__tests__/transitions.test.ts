import { describe, expect, it } from "vitest"
import {
    isAllowedQuoteTransition,
    syncDealStageForQuote,
    type DealQuoteSync,
} from "@/lib/quotes/transitions"

const at = new Date("2026-06-15T12:00:00.000Z")

describe("isAllowedQuoteTransition", () => {
    it("permite enviar o rechazar un borrador", () => {
        expect(isAllowedQuoteTransition("BORRADOR", "ENVIADA")).toBe(true)
        expect(isAllowedQuoteTransition("BORRADOR", "RECHAZADA")).toBe(true)
        expect(isAllowedQuoteTransition("BORRADOR", "ACEPTADA")).toBe(false)
    })

    it("no permite reabrir cotizaciones cerradas", () => {
        expect(isAllowedQuoteTransition("ACEPTADA", "ENVIADA")).toBe(false)
        expect(isAllowedQuoteTransition("RECHAZADA", "ACEPTADA")).toBe(false)
    })
})

describe("syncDealStageForQuote", () => {
    it("avanza a PROPUESTA_ENVIADA solo desde etapas iniciales", () => {
        expect(syncDealStageForQuote("ENVIADA", "PROSPECTO", at)).toEqual({
            stage: "PROPUESTA_ENVIADA",
            closedAt: null,
        } satisfies DealQuoteSync)
        expect(syncDealStageForQuote("ENVIADA", "CONTACTADO", at)?.stage).toBe(
            "PROPUESTA_ENVIADA"
        )
    })

    it("no retrocede un deal que ya está en NEGOCIACION", () => {
        expect(syncDealStageForQuote("ENVIADA", "NEGOCIACION", at)).toBeNull()
    })

    it("cierra el deal al aceptar o rechazar", () => {
        expect(syncDealStageForQuote("ACEPTADA", "NEGOCIACION", at)).toEqual({
            stage: "CERRADO_GANADO",
            closedAt: at,
        })
        expect(syncDealStageForQuote("RECHAZADA", "CONTACTADO", at)).toEqual({
            stage: "CERRADO_PERDIDO",
            closedAt: at,
        })
    })

    it("no pisa deals que ya están cerrados", () => {
        expect(syncDealStageForQuote("ACEPTADA", "CERRADO_PERDIDO", at)).toBeNull()
        expect(syncDealStageForQuote("RECHAZADA", "CERRADO_GANADO", at)).toBeNull()
    })

    it("no mueve el deal al volver a borrador", () => {
        expect(syncDealStageForQuote("BORRADOR", "CONTACTADO", at)).toBeNull()
    })
})
