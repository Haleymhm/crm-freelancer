import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({
    lookup: vi.fn(),
}))

vi.mock("node:dns/promises", () => ({
    lookup: mocks.lookup,
}))

import {
    ALLOWED_SMTP_PORTS,
    isAllowedSmtpPort,
    isPrivateOrReservedIp,
    isValidSmtpHostSyntax,
    resolvePublicSmtpHost,
    SmtpHostValidationError,
} from "@/lib/email/smtp-validation"

beforeEach(() => {
    mocks.lookup.mockReset()
})

describe("validación SMTP", () => {
    it("solo permite los puertos 25, 465, 587 y 2525", () => {
        expect([...ALLOWED_SMTP_PORTS]).toEqual([25, 465, 587, 2525])
        for (const port of [25, 465, 587, 2525]) {
            expect(isAllowedSmtpPort(port)).toBe(true)
        }
        for (const port of [0, 22, 80, 443, 1025, 3306, 4650]) {
            expect(isAllowedSmtpPort(port)).toBe(false)
        }
    })

    it("acepta hosts y literales IP públicos y rechaza URLs, rutas y credenciales", () => {
        for (const host of [
            "smtp.ejemplo.cl",
            "mail.sub.ejemplo-1.cl",
            "8.8.8.8",
            "2606:4700:4700::1111",
        ]) {
            expect(isValidSmtpHostSyntax(host)).toBe(true)
        }
        for (const host of [
            "",
            "localhost",
            "http://smtp.ejemplo.cl",
            "smtp.ejemplo.cl/ruta",
            "user:pass@smtp.ejemplo.cl",
            "smtp ejemplo.cl",
            "smtp..ejemplo.cl",
            "-malo.ejemplo.cl",
            "malo-.ejemplo.cl",
            "smtp.ejemplo.cl:587",
            "[127.0.0.1]",
        ]) {
            expect(isValidSmtpHostSyntax(host)).toBe(false)
        }
    })

    it("detecta IPv4 privadas, loopback, CGNAT, metadata y reservadas", () => {
        for (const ip of [
            "0.0.0.0",
            "10.0.0.1",
            "100.64.0.1",
            "100.127.255.254",
            "127.0.0.1",
            "169.254.169.254",
            "172.16.0.1",
            "172.31.255.255",
            "192.0.0.1",
            "192.0.2.10",
            "192.88.99.1",
            "192.168.1.1",
            "198.18.0.1",
            "198.51.100.1",
            "203.0.113.1",
            "224.0.0.1",
            "255.255.255.255",
        ]) {
            expect(isPrivateOrReservedIp(ip), ip).toBe(true)
        }
        for (const ip of ["1.1.1.1", "8.8.8.8", "100.63.255.255", "172.15.255.255", "172.32.0.1"]) {
            expect(isPrivateOrReservedIp(ip), ip).toBe(false)
        }
    })

    it("detecta IPv6 privadas, loopback, link-local, ULA, multicast y NAT64", () => {
        for (const ip of [
            "::",
            "::1",
            "fe80::1",
            "fc00::1",
            "fd12:3456:789a::1",
            "ff02::1",
            "2001:db8::1",
            "2001:10::1",
            "100::1",
            "::ffff:127.0.0.1",
            "::ffff:10.0.0.1",
            "64:ff9b::7f00:1",
            "64:ff9b::a00:1",
            "fe80::1%eth0",
        ]) {
            expect(isPrivateOrReservedIp(ip), ip).toBe(true)
        }
        expect(isPrivateOrReservedIp("2606:4700:4700::1111")).toBe(false)
        expect(isPrivateOrReservedIp("2001:4860:4860::8888")).toBe(false)
    })

    it("rechaza localhost e IPs privadas sin consultar DNS", async () => {
        for (const host of ["localhost", "foo.localhost", "127.0.0.1", "10.1.2.3", "::1", "169.254.169.254"]) {
            await expect(resolvePublicSmtpHost(host)).rejects.toBeInstanceOf(
                SmtpHostValidationError
            )
        }
        expect(mocks.lookup).not.toHaveBeenCalled()
    })

    it("resuelve el DNS y exige que TODAS las direcciones sean públicas", async () => {
        mocks.lookup.mockResolvedValue([
            { address: "8.8.8.8", family: 4 },
            { address: "10.0.0.5", family: 4 },
        ])
        await expect(resolvePublicSmtpHost("smtp.ejemplo.cl")).rejects.toBeInstanceOf(
            SmtpHostValidationError
        )

        mocks.lookup.mockResolvedValue([
            { address: "2606:4700:4700::1111", family: 6 },
            { address: "fc00::1", family: 6 },
        ])
        await expect(resolvePublicSmtpHost("smtp.ejemplo.cl")).rejects.toBeInstanceOf(
            SmtpHostValidationError
        )

        mocks.lookup.mockResolvedValue([
            { address: "8.8.8.8", family: 4 },
            { address: "2606:4700:4700::1111", family: 6 },
        ])
        await expect(resolvePublicSmtpHost("SMTP.Ejemplo.CL")).resolves.toEqual({
            hostname: "smtp.ejemplo.cl",
            addresses: ["8.8.8.8", "2606:4700:4700::1111"],
        })
    })

    it("acepta un literal IP público sin consultar DNS", async () => {
        await expect(resolvePublicSmtpHost("8.8.8.8")).resolves.toEqual({
            hostname: "8.8.8.8",
            addresses: ["8.8.8.8"],
        })
        expect(mocks.lookup).not.toHaveBeenCalled()
    })

    it("falla con error controlado si el DNS no responde o devuelve vacío", async () => {
        mocks.lookup.mockRejectedValue(new Error("ENOTFOUND"))
        await expect(resolvePublicSmtpHost("smtp.inexistente.cl")).rejects.toBeInstanceOf(
            SmtpHostValidationError
        )

        mocks.lookup.mockResolvedValue([])
        await expect(resolvePublicSmtpHost("smtp.vacio.cl")).rejects.toBeInstanceOf(
            SmtpHostValidationError
        )
    })
})
