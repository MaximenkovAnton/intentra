import { defineConfig, devices } from "@playwright/test"

const PORT = Number(process.env.PWA_PORT ?? 4190)

export default defineConfig({
  testDir: "./e2e",
  testMatch: ["pwa.spec.ts", "pwa-push.spec.ts"],
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: "list",
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    locale: "ru-RU",
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "desktop",
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "mobile",
      use: { ...devices["Pixel 7"] },
    },
  ],
})
