import { afterEach, describe, expect, it } from "vitest"
import {
    getEmailDomain,
    isDisposableEmailDomain,
} from "@/lib/antiabuse/disposable-domains"
import {
    DEFAULT_DAILY_EMAIL_QUOTA,
    evaluateEmailQuota,
    getDailyEmailQuota,
} from "@/lib/antiabuse/email-quota"
import { isValidDeviceId } from "@/lib/antiabuse/device"

const ORIGINAL = { ...process.env }

afterEach(() => {
    for (const key of ["ALLOWED_EMAIL_DOMAINS", "EMAIL_DAILY_QUOTA"]) {
        if (ORIGINAL[key] === undefined) delete process.env[key]
        else process.env[key] = ORIGINAL[key]
    }
})

describe("dominios desechables", () => {
    it("detecta proveedores temporales conocidos y sus subdominios", () => {
        expect(isDisposableEmailDomain("persona@mailinator.com")).toBe(true)
        expect(isDisposableEmailDomain("persona@buzon.mailinator.com")).toBe(true)
        expect(isDisposableEmailDomain("Persona@YOPMAIL.COM")).toBe(true)
        expect(isDisposableEmailDomain("persona@guerrillamail.info")).toBe(true)
    })

    it("permite correos normales y cadenas inválidas", () => {
        expect(isDisposableEmailDomain("persona@gmail.com")).toBe(false)
        expect(isDisposableEmailDomain("persona@empresa.cl")).toBe(false)
        expect(isDisposableEmailDomain("sin-arroba")).toBe(false)
        expect(isDisposableEmailDomain("@mailinator.com")).toBe(false)
    })

    it("respeta la lista de dominios permitidos por entorno", () => {
        process.env.ALLOWED_EMAIL_DOMAINS = "mailinator.com, empresa.cl"
        expect(isDisposableEmailDomain("persona@mailinator.com")).toBe(false)
        expect(isDisposableEmailDomain("persona@empresa.cl")).toBe(false)
        expect(isDisposableEmailDomain("persona@yopmail.com")).toBe(true)
    })

    it("extrae el dominio en minúsculas", () => {
        expect(getEmailDomain("Persona@Empresa.CL")).toBe("empresa.cl")
        expect(getEmailDomain("sin-arroba")).toBeNull()
    })
})

describe("cuota de correo", () => {
    it("usa 50 correos por defecto y respeta la variable de entorno", () => {
        expect(getDailyEmailQuota()).toBe(DEFAULT_DAILY_EMAIL_QUOTA)
        process.env.EMAIL_DAILY_QUOTA = "12"
        expect(getDailyEmailQuota()).toBe(12)
        process.env.EMAIL_DAILY_QUOTA = "0"
        expect(getDailyEmailQuota()).toBe(DEFAULT_DAILY_EMAIL_QUOTA)
    })

    it("permite por debajo del límite y bloquea al alcanzarlo", () => {
        expect(evaluateEmailQuota(0, 50)).toEqual({ allowed: true, used: 0, limit: 50 })
        expect(evaluateEmailQuota(49, 50).allowed).toBe(true)
        expect(evaluateEmailQuota(50, 50).allowed).toBe(false)
        expect(evaluateEmailQuota(51, 50).allowed).toBe(false)
    })
})

describe("identificador de dispositivo", () => {
    it("acepta UUID y rechaza valores arbitrarios", () => {
        expect(isValidDeviceId("6f1c1f9e-3a2b-4c5d-8e7f-0123456789ab")).toBe(true)
        expect(isValidDeviceId("device-123")).toBe(false)
        expect(isValidDeviceId("")).toBe(false)
        expect(isValidDeviceId(undefined)).toBe(false)
    })
})
