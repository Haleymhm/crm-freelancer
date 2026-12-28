import { existsSync } from "node:fs"
import { defineConfig, devices } from "@playwright/test"

const port = Number(process.env.E2E_PORT ?? 3107)
const baseURL = process.env.E2E_BASE_URL ?? `http://127.0.0.1:${port}`
const e2eDatabaseUrl = process.env.E2E_DATABASE_URL

if (!e2eDatabaseUrl) {
    throw new Error(
        "E2E_DATABASE_URL es obligatoria. Usa una base de datos aislada; no se reutiliza DATABASE_URL por seguridad."
    )
}

const browserChannel =
    process.env.E2E_BROWSER_CHANNEL ??
    (!process.env.CI && existsSync("/usr/bin/google-chrome") ? "chrome" : undefined)

export default defineConfig({
    testDir: "./e2e",
    testMatch: "**/*.spec.ts",
    fullyParallel: false,
    workers: 1,
    forbidOnly: Boolean(process.env.CI),
    retries: process.env.CI ? 1 : 0,
    timeout: 45_000,
    expect: {
        timeout: 12_000,
    },
    reporter: [
        ["list"],
        ["html", { outputFolder: "playwright-report", open: "never" }],
    ],
    outputDir: "test-results",
    globalSetup: "./e2e/global-setup.ts",
    globalTeardown: "./e2e/global-teardown.ts",
    use: {
        baseURL,
        actionTimeout: 12_000,
        navigationTimeout: 30_000,
        screenshot: "only-on-failure",
        trace: "retain-on-failure",
        video: "retain-on-failure",
    },
    projects: [
        {
            name: "chromium",
            use: {
                ...devices["Desktop Chrome"],
                ...(browserChannel ? { channel: browserChannel } : {}),
            },
        },
    ],
    webServer: {
        command: `pnpm exec next start -p ${port}`,
        url: `${baseURL}/login`,
        timeout: 120_000,
        reuseExistingServer: false,
        stdout: "pipe",
        stderr: "pipe",
        env: {
            DATABASE_URL: e2eDatabaseUrl,
            AUTH_SECRET:
                process.env.E2E_AUTH_SECRET ??
                "e2e-auth-secret-only-for-automated-tests-2026",
            APP_URL: baseURL,
            E2E: "true",
            EMAIL_TRANSPORT: "mock",
            EMAIL_FROM: "CRM Freelancer <hola@plataforma.cl>",
            EMAIL_CONFIG_ENCRYPTION_KEY:
                process.env.E2E_EMAIL_CONFIG_ENCRYPTION_KEY ??
                "BwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwc=",
            WORKSPACES: "true",
        },
    },
})
