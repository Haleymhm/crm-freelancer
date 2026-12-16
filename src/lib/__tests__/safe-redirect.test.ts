import { describe, expect, it } from "vitest"
import { safeCallbackUrl } from "@/lib/safe-redirect"

describe("safeCallbackUrl", () => {
    it("acepta rutas internas", () => {
        expect(safeCallbackUrl("/invitaciones/abc")).toBe("/invitaciones/abc")
        expect(safeCallbackUrl("/")).toBe("/")
    })

    it("cae al inicio ante valores ausentes o externos", () => {
        expect(safeCallbackUrl(null)).toBe("/")
        expect(safeCallbackUrl(undefined)).toBe("/")
        expect(safeCallbackUrl("")).toBe("/")
        expect(safeCallbackUrl("https://evil.example")).toBe("/")
        expect(safeCallbackUrl("//evil.example")).toBe("/")
        expect(safeCallbackUrl("/\\evil.example")).toBe("/")
    })
})
