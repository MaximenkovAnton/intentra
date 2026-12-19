import { execFileSync } from "node:child_process"
import { expect, test } from "@playwright/test"
import type { Page, Route } from "@playwright/test"

import { platformWorkView } from "./support/pulse"


const user = {
  id: "00000000-0000-4000-8000-000000000002",
  email: "ada@example.com",
  name: "Ada Lovelace",
  avatarUrl: null,
  locale: "ru",
  isAdmin: false,
  theme: "dark",
  timezone: "UTC",
  activeProject: "alpha",
}

const context = {
  user,
  workspaces: [{ key: "platform", name: "Платформа", role: "owner", projectCount: 1 }],
  activeWorkspace: { key: "platform", name: "Платформа", role: "owner", projectCount: 1 },
  activeProject: { key: "alpha", name: "Alpha", role: "owner" },
  projects: [
    {
      id: "00000000-0000-4000-8000-000000000001",
      key: "alpha",
      name: "Alpha",
      role: "owner",
      counts: { intents: 1, openIntents: 1, members: 1, runners: 0, openEscalations: 1 },
    },
  ],
}

const intent = (index: number) => ({
  id: `00000000-0000-4000-8000-00000000010${String(index % 10)}`,
  project: { key: "alpha", name: "Alpha" },
  title: `Интент ${String(index)}`,
  status: "building",
  stage: { kind: "build", status: "running" },
  runner: null,
  activeSince: "2026-01-01T00:00:00.000Z",
  elapsedMs: 120_000,
  findings: { open: 0, blocking: 0 },
  diff: { files: 0, additions: 0, deletions: 0 },
  branch: null,
  commit: null,
  prUrl: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  acceptedAt: null,
})

const today = {
  project: { key: "alpha", name: "Alpha", role: "owner" },
  requiresYou: { escalations: [], awaitingAcceptance: [] },
  inMotion: Array.from({ length: 20 }, (_, index) => intent(index)),
  runners: [],
  week: {
    days: [1, 0, 0, 1, 0, 1, 0].map((accepted, index) => ({
      date: `2026-01-0${String(index + 1)}`,
      accepted,
    })),
    total: 3,
  },
}

const emptyWorkView = platformWorkView()
const workRow = emptyWorkView.intents.items[0]
if (workRow === undefined) throw new Error("work row fixture is missing")
const workView = {
  ...emptyWorkView,
  attention: [],
  segments: { all: 20, mine: 20, active: 20, queued: 0, done: 0 },
  intents: {
    items: Array.from({ length: 20 }, (_, index) => ({
      ...workRow,
      id: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
      title: `Интент ${String(index)}`,
    })),
    nextCursor: null,
  },
}

let signedOut = false

const api = async (route: Route): Promise<void> => {
  const path = new URL(route.request().url()).pathname
  if (route.request().method() === "POST" && path === "/api/auth/logout") {
    signedOut = true
    return route.fulfill({ json: { redirectUrl: null } })
  }
  if (signedOut) {
    return route.fulfill({
      status: 401,
      json: { code: "AUTH_REQUIRED", message: "Authentication required" },
    })
  }
  switch (path) {
    case "/api/auth/me":
      return route.fulfill({ json: user })
    case "/api/me/context":
      return route.fulfill({ json: context })
    case "/api/today":
      return route.fulfill({ json: today })
    case "/api/workspaces/platform/work":
      return route.fulfill({ json: workView })
    case "/api/notifications":
      return route.fulfill({ json: { items: [], nextCursor: null, unreadCount: 0 } })
    case "/api/notifications/unread-count":
      return route.fulfill({ json: { count: 0 } })
    case "/api/workspaces/platform/notifications/active":
      return route.fulfill({ json: { items: [], total: 0, generatedAt: "2026-01-01T00:00:00.000Z" } })
    case "/api/events":
      return route.fulfill({ status: 204, body: "" })
    default:
      return route.fulfill({ status: 404, json: { code: "NOT_FOUND", message: "stub" } })
  }
}

const stubApi = async (page: Page): Promise<void> => {
  await page.route("**/api/**", api)
}

const waitForController = async (page: Page): Promise<void> => {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  if (!(await page.evaluate(() => navigator.serviceWorker.controller !== null))) {
    await page.reload()
  }
  await expect
    .poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null), {
      timeout: 20_000,
    })
    .toBe(true)
}

const hasReadCache = async (page: Page): Promise<boolean> =>
  page.evaluate(
    () =>
      new Promise<boolean>((resolve) => {
        const request = indexedDB.open("intentra.read-cache")
        request.onerror = () => resolve(false)
        request.onsuccess = () => {
          const database = request.result
          if (!database.objectStoreNames.contains("keyval-store")) {
            database.close()
            resolve(false)
            return
          }
          const transaction = database.transaction("keyval-store", "readonly")
          const get = transaction.objectStore("keyval-store").get("keyval")
          get.onsuccess = () => {
            resolve(get.result !== undefined)
            database.close()
          }
          get.onerror = () => {
            resolve(false)
            database.close()
          }
        }
      }),
  )

test("is installable and worker-controlled in the built image (desktop and mobile)", async ({
  page,
  context,
}) => {
  await stubApi(page)
  await page.goto("/")
  await waitForController(page)

  const session = await context.newCDPSession(page)
  await session.send("Page.enable")
  const result = (await session.send("Page.getInstallabilityErrors")) as {
    installabilityErrors: unknown[]
  }
  expect(result.installabilityErrors).toHaveLength(0)

  const manifest = (await page.evaluate(async () => {
    const response = await fetch("/manifest.webmanifest")
    return response.json()
  })) as { name: string; display: string }
  expect(manifest.name).toBe("Intentra")
  expect(manifest.display).toBe("standalone")
  expect(await page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true)
})

test("serves no-cache shell headers and an immutable hashed asset from the image", async ({
  request,
}) => {
  for (const path of ["/", "/overview", "/index.html", "/sw.js", "/manifest.webmanifest", "/offline.html"]) {
    const response = await request.get(path)
    expect(response.status(), path).toBe(200)
    expect(response.headers()["cache-control"], path).toBe("no-cache")
  }

  const index = await (await request.get("/index.html")).text()
  const asset = /\/assets\/[^"')]+\.js/.exec(index)?.[0]
  expect(asset).toBeDefined()
  if (asset === undefined) throw new Error("no hashed asset in index.html")
  const response = await request.get(asset)
  expect(response.headers()["cache-control"]).toBe("public, max-age=31536000, immutable")
})

test("sends the worker/manifest CSP from the built image", async ({ request }) => {
  for (const path of ["/", "/overview", "/healthz"]) {
    const csp = (await request.get(path)).headers()["content-security-policy"] ?? ""
    expect(csp, path).toContain("worker-src 'self'")
    expect(csp, path).toContain("manifest-src 'self'")
    expect(csp, path).toContain("style-src-attr 'unsafe-inline'")
    expect(csp, path).toContain(
      "script-src 'self' 'sha256-HRGnYJPEI54GBA4djdeMdG57TegvfRYLUx4VDz8xM7g='",
    )
    expect(csp, path).toContain("img-src 'self' data:")
    expect(csp, path).not.toMatch(/img-src[^;]*https?:\/\//)
  }
})

test("reloads /overview offline from the precache and the persisted read cache", async ({
  page,
  context,
}) => {
  await stubApi(page)
  await page.goto("/overview")
  await expect(page.getByRole("heading", { name: "Работа" })).toBeVisible()
  await waitForController(page)
  await page.reload()
  await expect(page.getByRole("heading", { name: "Работа" })).toBeVisible()
  await expect.poll(() => hasReadCache(page), { timeout: 20_000 }).toBe(true)

  await context.setOffline(true)
  await context.unroute("**/api/**")
  await page.reload()

  await expect(page.getByRole("heading", { name: "Работа" })).toBeVisible()
  await expect(
    page.locator("#main-content").getByText("Нет связи. Показаны последние загруженные данные."),
  ).toBeVisible()
  await expect(page.getByText("Не удалось загрузить приложение.")).toHaveCount(0)
})

test("offers the update toast when the image serves a new worker @update", async ({ page }) => {
  const container = process.env.PWA_CONTAINER
  const source = process.env.PWA_SW_SOURCE
  const original = process.env.PWA_SW_ORIGINAL
  if (container === undefined || source === undefined || original === undefined) {
    throw new Error(
      "PWA_CONTAINER, PWA_SW_SOURCE and PWA_SW_ORIGINAL are required for the update test",
    )
  }
  execFileSync("docker", ["cp", original, `${container}:/usr/share/nginx/html/sw.js`])

  await stubApi(page)
  await page.goto("/overview")
  await expect(page.getByRole("heading", { name: "Работа" })).toBeVisible()
  await waitForController(page)
  // The today query resolves after the heading; wait for the work rows so a late
  // insertion cannot shift the scroll position that the update restore asserts.
  await expect(page.locator(".p-work-row")).toHaveCount(20)
  await page.evaluate(() => {
    ;(window as unknown as { __pwaUpdateBeforeReload?: string }).__pwaUpdateBeforeReload = "set"
  })
  await page.evaluate(() => window.scrollTo(0, 400))

  execFileSync("docker", ["cp", source, `${container}:/usr/share/nginx/html/sw.js`])

  await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.getRegistration("/sw.js")
    await registration?.update()
  })

  await expect(page.getByText("Доступна новая версия")).toBeVisible({ timeout: 20_000 })
  await page.locator("#pwa-update-trigger").click({ force: true })

  await expect
    .poll(
      async () => {
        try {
          return await page.evaluate(
            () =>
              (window as unknown as { __pwaUpdateBeforeReload?: string })
                .__pwaUpdateBeforeReload ?? "reloaded",
          )
        } catch {
          return "reloaded"
        }
      },
      { timeout: 20_000 },
    )
    .toBe("reloaded")

  // The contract is that the reload reaches the saved point, not that nothing moves
  // afterwards: on a slow mobile load a row that mounts above the anchor makes the
  // browser keep the viewport and grow scrollY past 400 (observed 498 on CI), while a
  // dropped restore falls back to the top of the page.
  await expect
    .poll(async () => page.evaluate(() => window.scrollY), { timeout: 20_000 })
    .toBeGreaterThanOrEqual(400)
  const restored = await page.evaluate(() => ({
    reloadMarker: window.sessionStorage.getItem("intentra.pwa.update-reload"),
    update: window.sessionStorage.getItem("intentra.pwa.update"),
  }))
  expect(restored.reloadMarker).toBeNull()
  expect(restored.update).toContain('"scrollY":400')
})

test("signs out every open tab of the built image @signout", async ({ context }) => {
  signedOut = false
  const first = await context.newPage()
  await stubApi(first)
  await first.goto("/overview")
  await expect(first.getByRole("heading", { name: "Работа" })).toBeVisible()

  const second = await context.newPage()
  await stubApi(second)
  await second.goto("/overview")
  await expect(second.getByRole("heading", { name: "Работа" })).toBeVisible()
  await expect.poll(() => hasReadCache(second), { timeout: 20_000 }).toBe(true)

  await first.getByRole("button", { name: /Меню пользователя/ }).click()
  await first.getByRole("button", { name: "Выйти" }).click()

  await expect(second).toHaveURL(/\/login$/)
  await expect(second.getByRole("heading", { name: "Вход в Intentra" })).toBeVisible()
  await expect.poll(() => hasReadCache(second), { timeout: 20_000 }).toBe(false)
})
