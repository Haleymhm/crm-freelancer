import "server-only"

/**
 * Limitador de tasa con dos backends:
 *
 * - Redis/Upstash (recomendado en producción y multi-instancia) cuando están
 *   definidas `UPSTASH_REDIS_REST_URL`/`UPSTASH_REDIS_REST_TOKEN` (o las
 *   variables equivalentes `KV_REST_API_URL`/`KV_REST_API_TOKEN`).
 * - Memoria del proceso como fallback (desarrollo, tests o si Redis falla).
 *
 * Redis usa ventanas fijas por clave, atómicas mediante scripts Lua. Si una
 * llamada a Redis falla se registra un aviso y se usa el backend en memoria,
 * de forma que el rate limiting nunca tumba una petición.
 */

function getRedisUrl(): string | null {
    return (
        process.env.UPSTASH_REDIS_REST_URL?.trim() ||
        process.env.KV_REST_API_URL?.trim() ||
        null
    )
}

function getRedisToken(): string | null {
    return (
        process.env.UPSTASH_REDIS_REST_TOKEN?.trim() ||
        process.env.KV_REST_API_TOKEN?.trim() ||
        null
    )
}

export function isRedisRateLimitEnabled(): boolean {
    return Boolean(getRedisUrl() && getRedisToken())
}

let redisWarned = false

function warnRedis(operation: string, error: unknown): void {
    if (redisWarned) return
    redisWarned = true
    console.warn("rate_limit_redis_unavailable", {
        operation,
        message: error instanceof Error ? error.message : String(error),
    })
}

/** Ejecuta un comando Redis por la API REST de Upstash. */
async function redisCommand(command: (string | number)[]): Promise<unknown> {
    const url = getRedisUrl()
    const token = getRedisToken()
    if (!url || !token) throw new Error("Redis no configurado")

    const response = await fetch(url, {
        method: "POST",
        headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
        },
        body: JSON.stringify(command),
        signal: AbortSignal.timeout(1500),
    })

    if (!response.ok) {
        throw new Error(`Redis respondió ${response.status}`)
    }

    const payload = (await response.json()) as { result?: unknown; error?: string }
    if (payload.error) throw new Error(payload.error)
    return payload.result
}

const INCR_WITH_TTL_SCRIPT = `
local current = redis.call('INCR', KEYS[1])
if current == 1 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
end
return current
`

interface RateLimitEntry {
    timestamps: number[]
}

export interface RateLimitResult {
    success: boolean
    remaining: number
}

/**
 * Ventana deslizante en memoria. Exportada para poder probarla de forma
 * aislada; en la aplicación se usan las instancias de más abajo.
 */
export class SlidingWindowLimiter {
    private store = new Map<string, RateLimitEntry>()
    private readonly maxRequests: number
    private readonly windowMs: number
    private readonly namespace: string

    constructor(maxRequests: number, windowSeconds: number, namespace = "default") {
        this.maxRequests = maxRequests
        this.windowMs = windowSeconds * 1000
        this.namespace = namespace
    }

    private runInMemory(key: string): RateLimitResult {
        const now = Date.now()
        const windowStart = now - this.windowMs
        const entry = this.store.get(key) ?? { timestamps: [] }

        entry.timestamps = entry.timestamps.filter((ts) => ts > windowStart)

        if (entry.timestamps.length >= this.maxRequests) {
            this.store.set(key, entry)
            return { success: false, remaining: 0 }
        }

        entry.timestamps.push(now)
        this.store.set(key, entry)

        if (this.store.size > 10_000) {
            for (const [storedKey, value] of this.store.entries()) {
                if (value.timestamps.every((ts) => ts <= windowStart)) {
                    this.store.delete(storedKey)
                }
            }
        }

        return {
            success: true,
            remaining: this.maxRequests - entry.timestamps.length,
        }
    }

    async limit(key: string): Promise<RateLimitResult> {
        if (!isRedisRateLimitEnabled()) return this.runInMemory(key)

        const bucket = Math.floor(Date.now() / this.windowMs)
        const redisKey = `ratelimit:${this.namespace}:${key}:${bucket}`

        try {
            const count = Number(
                await redisCommand([
                    "EVAL",
                    INCR_WITH_TTL_SCRIPT,
                    "1",
                    redisKey,
                    String(this.windowMs + 1000),
                ])
            )

            return {
                success: count <= this.maxRequests,
                remaining: Math.max(0, this.maxRequests - count),
            }
        } catch (error) {
            warnRedis("limit", error)
            return this.runInMemory(key)
        }
    }
}

interface LockoutEntry {
    failures: number
    lockedUntil: number
}

const RECORD_FAILURE_SCRIPT = `
local current = redis.call('INCR', KEYS[1])
redis.call('PEXPIRE', KEYS[1], ARGV[1])
return current
`

/**
 * Bloqueo progresivo exponencial tras intentos fallidos de autenticación.
 * Los contadores caducan solos para no bloquear cuentas de forma permanente.
 */
export class ProgressiveLockout {
    private store = new Map<string, LockoutEntry>()
    private readonly threshold: number
    private readonly baseLockMs: number
    private readonly maxLockMs: number
    private readonly namespace: string

    constructor(
        threshold = 5,
        baseLockSeconds = 60,
        maxLockSeconds = 3600,
        namespace = "default"
    ) {
        this.threshold = threshold
        this.baseLockMs = baseLockSeconds * 1000
        this.maxLockMs = maxLockSeconds * 1000
        this.namespace = namespace
    }

    private lockMsFor(failures: number): number {
        const exponent = failures - this.threshold
        return Math.min(this.baseLockMs * Math.pow(2, exponent), this.maxLockMs)
    }

    private failuresKey(key: string): string {
        return `lockout:${this.namespace}:failures:${key}`
    }

    private lockKey(key: string): string {
        return `lockout:${this.namespace}:lock:${key}`
    }

    isLocked(key: string): boolean {
        const entry = this.store.get(key)
        return Boolean(entry && entry.lockedUntil > Date.now())
    }

    async isLockedAsync(key: string): Promise<boolean> {
        if (this.isLocked(key)) return true
        if (!isRedisRateLimitEnabled()) return false

        try {
            const result = Number(await redisCommand(["EXISTS", this.lockKey(key)]))
            return result === 1
        } catch (error) {
            warnRedis("lockout_is_locked", error)
            return false
        }
    }

    recordFailure(key: string): void {
        const now = Date.now()
        const entry = this.store.get(key) ?? { failures: 0, lockedUntil: 0 }
        entry.failures += 1

        if (entry.failures >= this.threshold) {
            entry.lockedUntil = now + this.lockMsFor(entry.failures)
        }

        this.store.set(key, entry)
    }

    async recordFailureAsync(key: string): Promise<void> {
        this.recordFailure(key)
        if (!isRedisRateLimitEnabled()) return

        try {
            const failures = Number(
                await redisCommand([
                    "EVAL",
                    RECORD_FAILURE_SCRIPT,
                    "1",
                    this.failuresKey(key),
                    String(Math.ceil(this.maxLockMs / 1000)),
                ])
            )

            if (failures >= this.threshold) {
                await redisCommand([
                    "SET",
                    this.lockKey(key),
                    "1",
                    "PX",
                    String(this.lockMsFor(failures)),
                ])
            }
        } catch (error) {
            warnRedis("lockout_record_failure", error)
        }
    }

    reset(key: string): void {
        this.store.delete(key)
    }

    async resetAsync(key: string): Promise<void> {
        this.reset(key)
        if (!isRedisRateLimitEnabled()) return

        try {
            await redisCommand(["DEL", this.failuresKey(key), this.lockKey(key)])
        } catch (error) {
            warnRedis("lockout_reset", error)
        }
    }
}

export const loginLimiter = new SlidingWindowLimiter(5, 60, "login")
export const registerLimiter = new SlidingWindowLimiter(3, 60, "register")
// Límites antiabuso de registro: por red y por dispositivo.
export const registerIpLimiter = new SlidingWindowLimiter(5, 3600, "register-ip")
export const registerDeviceLimiter = new SlidingWindowLimiter(
    3,
    24 * 3600,
    "register-device"
)
export const authRouteLimiter = new SlidingWindowLimiter(20, 60, "auth-route")
export const mutationLimiter = new SlidingWindowLimiter(60, 60, "mutation")
export const loginLockout = new ProgressiveLockout(5, 60, 3600, "login")

// Envío de correo (ventanas de una hora según SEND_EMAIL.md)
export const emailTestLimiter = new SlidingWindowLimiter(5, 3600, "email-test")
export const emailManualLimiter = new SlidingWindowLimiter(10, 3600, "email-manual")
export const emailDocumentLimiter = new SlidingWindowLimiter(20, 3600, "email-document")

// Verificación de email y recuperación de contraseña
export const authEmailLimiter = new SlidingWindowLimiter(5, 3600, "auth-email")
// Reenvío de verificación por cuenta (además del límite por IP de authEmailLimiter)
export const verificationResendLimiter = new SlidingWindowLimiter(
    3,
    3600,
    "verification-resend"
)

// Gestión de equipo e invitaciones por workspace
export const invitationLimiter = new SlidingWindowLimiter(20, 3600, "invitation")
export const teamLimiter = new SlidingWindowLimiter(60, 3600, "team")

// Configuración de correo por workspace
export const workspaceEmailConfigLimiter = new SlidingWindowLimiter(
    30,
    3600,
    "workspace-email-config"
)
export const workspaceEmailTestLimiter = new SlidingWindowLimiter(
    5,
    3600,
    "workspace-email-test"
)
