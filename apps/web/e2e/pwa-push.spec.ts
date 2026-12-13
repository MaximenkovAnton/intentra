import { expect, test } from "@playwright/test"
import type { BrowserContext, CDPSession, Page, Route } from "@playwright/test"

// The headless shell used by the rest of the PWA suite denies the Notification
// permission; the full Chromium channel is required for a real push delivery.
test.use({ channel: "chromium" })

const PORT = Number(process.env.PWA_PORT ?? 4190)
const ORIGIN = `http://127.0.0.1:${String(PORT)}`
const intentId = "00000000-0000-4000-8000-000000000003"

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

const shellContext = {
  user,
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

const today = {
  project: { key: "alpha", name: "Alpha", role: "owner" },
  requiresYou: { escalations: [], awaitingAcceptance: [] },
  inMotion: [],
  runners: [],
  week: { days: [], total: 0 },
}

const api = async (route: Route): Promise<void> => {
  const path = new URL(route.request().url()).pathname
  switch (path) {
    case "/api/auth/me":
      return route.fulfill({ json: user })
    case "/api/me/context":
      return route.fulfill({ json: shellContext })
    case "/api/today":
      return route.fulfill({ json: today })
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

type InstalledApp = { cdp: CDPSession; registrationId: string }

const openInstalledApp = async (page: Page, context: BrowserContext): Promise<InstalledApp> => {
  await context.grantPermissions(["notifications"], { origin: ORIGIN })
  await stubApi(page)
  const cdp = await context.newCDPSession(page)
  const registrations: { registrationId: string; scopeURL: string; isDeleted: boolean }[] = []
  cdp.on("ServiceWorker.workerRegistrationUpdated", (event) => {
    registrations.push(...event.registrations)
  })
  await cdp.send("ServiceWorker.enable")

  await page.goto("/overview?sw=1")
  await expect(page.getByRole("heading", { name: "Работа" })).toBeVisible()
  await expect
    .poll(async () => page.evaluate(async () => (await navigator.serviceWorker.ready).active?.state))
    .toBe("activated")
  await waitForController(page)

  const activeRegistrations = () => {
    const byId = new Map<string, { registrationId: string; scopeURL: string; isDeleted: boolean }>()
    for (const entry of registrations) {
      if (entry.isDeleted) byId.delete(entry.registrationId)
      else byId.set(entry.registrationId, entry)
    }
    return [...byId.values()].filter((entry) => entry.scopeURL === `${ORIGIN}/`)
  }
  await expect.poll(() => activeRegistrations().length).toBe(1)
  const registration = activeRegistrations()[0]
  if (registration === undefined) throw new Error("push registration not found")

  await page.reload()
  await expect(page.getByRole("heading", { name: "Работа" })).toBeVisible()
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true)

  return { cdp, registrationId: registration.registrationId }
}

type Push = { title: string; tag: string; kind?: string }

const deliverPush = async (cdp: CDPSession, registrationId: string, push: Push): Promise<void> => {
  await cdp.send("ServiceWorker.deliverPushMessage", {
    origin: ORIGIN,
    registrationId,
    data: JSON.stringify({
      kind: push.kind ?? "escalation",
      projectName: "Alpha",
      title: push.title,
      deepLink: `/intents/${intentId}`,
      tag: push.tag,
    }),
  })
}

const shownNotifications = (page: Page) =>
  page.evaluate(async () => {
    const active = await navigator.serviceWorker.ready
    return (await active.getNotifications()).map((notification) => ({
      title: notification.title,
      body: notification.body,
      tag: notification.tag,
      data: notification.data as { kind?: string; url?: string },
    }))
  })

test("serves a privacy-bounded push notification in the installed app @push", async ({
  page,
  context,
}) => {
  const consoleErrors: string[] = []
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text())
  })
  page.on("pageerror", (error) => consoleErrors.push(error.message))
  const { cdp, registrationId } = await openInstalledApp(page, context)

  await deliverPush(cdp, registrationId, { title: "Alpha rollout", tag: `intent:${intentId}` })

  await expect.poll(async () => (await shownNotifications(page)).length).toBe(1)

  const shown = await shownNotifications(page)
  expect(shown).toEqual([
    {
      title: "Alpha rollout",
      body: "Alpha · Alpha rollout",
      tag: `intent:${intentId}`,
      data: { kind: "escalation", url: `/intents/${intentId}` },
    },
  ])

  const worker = context.serviceWorkers()[0]
  if (worker === undefined) throw new Error("service worker target not found")
  const clicked = await worker.evaluate(async () => {
    const scope = globalThis as unknown as {
      registration: { getNotifications: () => Promise<Notification[]> }
      dispatchEvent: (event: Event) => boolean
    }
    const notification = (await scope.registration.getNotifications())[0]
    if (notification === undefined) return false
    const event = new Event("notificationclick") as Event & {
      notification: Notification
      waitUntil: (promise: Promise<unknown>) => void
    }
    event.notification = notification
    event.waitUntil = () => undefined
    scope.dispatchEvent(event)
    return true
  })
  expect(clicked).toBe(true)
  await expect.poll(() => page.url()).toMatch(new RegExp(`/intents/${intentId}$`))
  // The stubbed API has no intent route, so the deep-linked page answers 404 there;
  // the push proof is the payload and the click target asserted above.
  expect(consoleErrors.filter((error) => !error.startsWith("Failed to load resource:"))).toEqual([])
})

test("replaces the previous notification of the same intent", async ({ page, context }) => {
  const { cdp, registrationId } = await openInstalledApp(page, context)
  const tag = `intent:${intentId}`

  await deliverPush(cdp, registrationId, { title: "Alpha rollout", tag })
  await expect.poll(async () => (await shownNotifications(page)).length).toBe(1)

  await deliverPush(cdp, registrationId, { title: "Alpha rollout updated", tag })
  await expect
    .poll(async () => (await shownNotifications(page)).map((notification) => notification.title))
    .toEqual(["Alpha rollout updated"])

  const shown = await shownNotifications(page)
  expect(shown).toHaveLength(1)
  expect(shown[0]?.tag).toBe(tag)
})
