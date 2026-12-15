import { describe, expect, it } from "vitest"
import { NextRequest } from "next/server"
import { readJsonBody } from "@/lib/http/request"

function requestWithBody(body: string, headers: Record<string, string> = {}) {
    return new NextRequest("http://localhost/api/test", {
        method: "POST",
        body,
        headers: { "content-type": "application/json", ...headers },
    })
}

describe("readJsonBody", () => {
    it("parsea un JSON válido", async () => {
        const result = await readJsonBody(requestWithBody('{"name":"Ana"}'))
        expect(result.ok).toBe(true)
        if (result.ok) expect(result.data).toEqual({ name: "Ana" })
    })

    it("acepta un cuerpo vacío como null", async () => {
        const result = await readJsonBody(requestWithBody(""))
        expect(result.ok).toBe(true)
        if (result.ok) expect(result.data).toBeNull()
    })

    it("rechaza JSON inválido con 400", async () => {
        const result = await readJsonBody(requestWithBody("{no-json"))
        expect(result.ok).toBe(false)
        if (!result.ok) expect(result.response.status).toBe(400)
    })

    it("rechaza cuerpos que declaran superar el límite con 413", async () => {
        const result = await readJsonBody(
            requestWithBody('{"a":1}', { "content-length": "2000000" })
        )
        expect(result.ok).toBe(false)
        if (!result.ok) expect(result.response.status).toBe(413)
    })

    it("rechaza cuerpos reales que superan el límite", async () => {
        const result = await readJsonBody(requestWithBody(JSON.stringify({ a: "x".repeat(2048) })), 1024)
        expect(result.ok).toBe(false)
        if (!result.ok) expect(result.response.status).toBe(413)
    })
})
