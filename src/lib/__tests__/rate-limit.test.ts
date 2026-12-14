import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

beforeEach(() => {
    delete process.env.UPSTASH_REDIS_REST_URL
    delete process.env.UPSTASH_REDIS_REST_TOKEN
    delete process.env.KV_REST_API_URL
    delete process.env.KV_REST_API_TOKEN
    vi.resetModules()
})

afterEach(() => {
    vi.useRealTimers()
})

describe("SlidingWindowLimiter", () => {
    it("permite hasta el máximo y luego bloquea la misma clave", async () => {
        const { SlidingWindowLimiter } = await import("@/lib/rate-limit")
        const limiter = new SlidingWindowLimiter(2, 60, "test")

        await expect(limiter.limit("ip")).resolves.toEqual({ success: true, remaining: 1 })
        await expect(limiter.limit("ip")).resolves.toEqual({ success: true, remaining: 0 })
        await expect(limiter.limit("ip")).resolves.toEqual({ success: false, remaining: 0 })
    })

    it("aísla las claves y vuelve a permitir al pasar la ventana", async () => {
        vi.useFakeTimers()
        vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"))

        const { SlidingWindowLimiter } = await import("@/lib/rate-limit")
        const limiter = new SlidingWindowLimiter(1, 60, "test")

        expect((await limiter.limit("a")).success).toBe(true)
        expect((await limiter.limit("b")).success).toBe(true)
        expect((await limiter.limit("a")).success).toBe(false)

        vi.setSystemTime(new Date("2026-01-01T00:01:01.000Z"))
        expect((await limiter.limit("a")).success).toBe(true)
    })
})

describe("ProgressiveLockout", () => {
    it("bloquea tras superar el umbral y se limpia con reset", async () => {
        const { ProgressiveLockout } = await import("@/lib/rate-limit")
        const lockout = new ProgressiveLockout(2, 60, 3600, "test")

        await lockout.recordFailureAsync("cuenta")
        expect(await lockout.isLockedAsync("cuenta")).toBe(false)

        await lockout.recordFailureAsync("cuenta")
        expect(await lockout.isLockedAsync("cuenta")).toBe(true)

        await lockout.resetAsync("cuenta")
        expect(await lockout.isLockedAsync("cuenta")).toBe(false)
    })

    it("desbloquea al caducar el tiempo de bloqueo", async () => {
        vi.useFakeTimers()
        vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"))

        const { ProgressiveLockout } = await import("@/lib/rate-limit")
        const lockout = new ProgressiveLockout(2, 1, 60, "test")

        await lockout.recordFailureAsync("cuenta")
        await lockout.recordFailureAsync("cuenta")
        expect(await lockout.isLockedAsync("cuenta")).toBe(true)

        vi.setSystemTime(new Date("2026-01-01T00:00:01.500Z"))
        expect(await lockout.isLockedAsync("cuenta")).toBe(false)
    })
})

describe("configuración de Redis", () => {
    it("detecta si el backend distribuido está configurado", async () => {
        const { isRedisRateLimitEnabled } = await import("@/lib/rate-limit")
        expect(isRedisRateLimitEnabled()).toBe(false)

        process.env.UPSTASH_REDIS_REST_URL = "https://example.upstash.io"
        process.env.UPSTASH_REDIS_REST_TOKEN = "token"
        expect(isRedisRateLimitEnabled()).toBe(true)
    })
})
