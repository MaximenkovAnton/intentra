import { expect, test } from "@playwright/test"
import type { BrowserContext, Page, Route } from "@playwright/test"
import { activeNotifications, platformWorkView } from "./support/pulse"

test.use({ channel: "chromium" })

const ORIGIN = "http://127.0.0.1:4173"
const userId = "00000000-0000-4000-8000-000000000002"
const projectId = "00000000-0000-4000-8000-000000000001"
const intentId = "00000000-0000-4000-8000-000000000003"

const user = {
  id: userId,
  email: "ada@example.com",
  name: "Ada Lovelace",
  avatarUrl: null,
  locale: "ru",
  isAdmin: false,
  theme: "dark",
  timezone: "Europe/Berlin",
  activeProject: "alpha",
}

const project = {
  id: projectId,
  key: "alpha",
  name: "Alpha",
  description: null,
  repoUrl: null,
  defaultBranch: "main",
  createdBy: userId,
  createdAt: "2026-01-01T00:00:00.000Z",
  archivedAt: null,
}

const intent = {
  id: intentId,
  projectId,
  title: "Alpha rollout",
  statement: "Нужно выкатить Alpha.",
  status: "building",
  createdBy: userId,
  createdAt: "2026-01-01T00:00:00.000Z",
  acceptedAt: null,
  pausedAt: null,
}

const stage = {
  id: "00000000-0000-4000-8000-000000000008",
  intentId,
  kind: "build",
  status: "running",
  attempt: 1,
  startedAt: "2026-01-01T00:00:00.000Z",
  finishedAt: null,
  error: null,
}

const json = (route: Route, body: unknown, status = 200) =>
  route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) })

const collectConsoleErrors = (page: Page): string[] => {
  const errors: string[] = []
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text())
  })
  page.on("pageerror", (error) => errors.push(error.message))
  return errors
}

const installApi = async (context: BrowserContext): Promise<void> => {
  await context.route("**/favicon.ico", (route) => route.fulfill({ status: 204, body: "" }))
  await context.route(/\/api\/events(\?.*)?$/, (route) =>
    route.fulfill({
      status: 200,
      headers: { "content-type": "text/event-stream", "cache-control": "no-cache" },
      body: ": ok\n\n",
    }),
  )
  await context.route("**/api/auth/me", (route) => json(route, user))
  await context.route("**/api/me/context", (route) =>
    json(route, {
      user,
      workspaces: [{ key: "platform", name: "Платформа", role: "owner" }],
      activeWorkspace: { key: "platform", name: "Платформа", role: "owner" },
      activeProject: { key: "alpha", name: "Alpha", role: "owner" },
      projects: [
        {
          ...project,
          role: "owner",
          counts: { intents: 1, openIntents: 1, members: 1, runners: 0, openEscalations: 0 },
        },
      ],
    }),
  )
  await context.route("**/api/workspaces/platform/work*", (route) =>
    json(route, platformWorkView()),
  )
  await context.route("**/api/today*", (route) =>
    json(route, {
      project: { key: "alpha", name: "Alpha", role: "owner" },
      requiresYou: { escalations: [], awaitingAcceptance: [] },
      inMotion: [],
      runners: [],
      week: { days: [], total: 0 },
    }),
  )
  await context.route("**/api/intents*", (route) =>
    json(route, { items: [], nextCursor: null }),
  )
  await context.route("**/api/notifications/unread-count*", (route) => json(route, { count: 0 }))
  await context.route("**/api/notifications*", (route) =>
    json(route, { items: [], nextCursor: null, unreadCount: 0 }),
  )
  await context.route("**/api/workspaces/*/notifications/active", (route) =>
    json(route, activeNotifications),
  )
  await context.route("**/api/channels", (route) =>
    json(route, {
      channels: {
        push: { available: true, reason: null },
        telegram: { available: false, reason: "not_configured" },
        email: { available: false, reason: "not_configured" },
      },
      preferences: [
        { kind: "escalation", inApp: true, push: true, telegram: false, email: false },
        { kind: "acceptance", inApp: true, push: true, telegram: false, email: false },
        { kind: "gate_failed", inApp: true, push: true, telegram: false, email: false },
        { kind: "runner_offline", inApp: true, push: true, telegram: false, email: false },
      ],
      quietHours: { enabled: true, start: "22:00", end: "08:00", timezone: "Europe/Berlin" },
      push: { publicKey: null, subscriptions: [] },
      telegram: { linked: false, username: null },
      digestHour: "08:00",
    }),
  )
  await context.route(`**/api/intents/${intentId}`, (route) =>
    json(route, { intent, card: null, openEscalations: [] }),
  )
  await context.route(`**/api/intents/${intentId}/overview`, (route) =>
    json(route, {
      intent,
      project: { key: "alpha", name: "Alpha" },
      stages: [stage],
      activeJob: null,
      lastEvent: null,
      next: null,
    }),
  )
  await context.route(`**/api/intents/${intentId}/spec`, (route) =>
    json(route, {
      spec: null,
      requirements: [],
      dodRows: [],
    }),
  )
  await context.route(`**/api/intents/${intentId}/evidence`, (route) =>
    json(route, {
      decisions: [],
      findings: [],
      verdicts: [],
      stages: [stage],
      jobs: [],
      gates: [],
      metrics: {
        durationMs: 0,
        humanWaitMs: 0,
        attempts: 0,
        inputTokens: 0,
        outputTokens: 0,
        findingsByClass: {},
        gates: { pass: 0, fail: 0, skipped: 0 },
      },
    }),
  )
  await context.route(`**/api/intents/${intentId}/messages*`, (route) =>
    json(route, { items: [], nextCursor: null }),
  )
  await context.route(`**/api/intents/${intentId}/findings`, (route) =>
    json(route, { items: [], nextCursor: null }),
  )
  await context.route(`**/api/intents/${intentId}/plan`, (route) => json(route, { tasks: [] }))
  await context.route(`**/api/intents/${intentId}/jobs`, (route) =>
    json(route, { items: [], nextCursor: null }),
  )
  await context.route(`**/api/intents/${intentId}/spec/versions`, (route) =>
    json(route, { items: [] }),
  )
  await context.route(`**/api/intents/${intentId}/memory`, (route) =>
    json(route, { claims: [], decisions: [] }),
  )
  await context.route("**/api/projects/alpha/members", (route) =>
    json(route, {
      items: [
        {
          userId,
          email: user.email,
          name: user.name,
          role: "owner",
          createdAt: "2026-01-01T00:00:00.000Z",
        },
      ],
      nextCursor: null,
    }),
  )
  await context.route("**/api/projects/alpha", (route) => json(route, project))
  await context.route("**/api/projects", (route) => json(route, { items: [project], nextCursor: null }))
}

test("shows a desktop push notification and opens its deep link", async ({ context, page }) => {
  await context.grantPermissions(["notifications"], { origin: ORIGIN })
  const consoleErrors = collectConsoleErrors(page)
  await installApi(context)

  const cdp = await context.newCDPSession(page)
  const registrations: { registrationId: string; scopeURL: string; isDeleted: boolean }[] = []
  cdp.on("ServiceWorker.workerRegistrationUpdated", (event) => {
    registrations.push(...event.registrations)
  })
  await cdp.send("ServiceWorker.enable")

  await page.goto("/work?sw=1")
  await expect(page.getByRole("heading", { name: "Работа" })).toBeVisible()

  await expect
    .poll(async () => page.evaluate(async () => (await navigator.serviceWorker.ready).active?.state))
    .toBe("activated")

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
  await expect
    .poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null))
    .toBe(true)

  await cdp.send("ServiceWorker.deliverPushMessage", {
    origin: ORIGIN,
    registrationId: registration.registrationId,
    data: JSON.stringify({
      kind: "escalation",
      projectName: "Alpha",
      title: "Alpha rollout",
      deepLink: `/intents/${intentId}`,
    }),
  })

  await expect
    .poll(() =>
      page.evaluate(async () => {
        const active = await navigator.serviceWorker.ready
        return (await active.getNotifications()).length
      }),
    )
    .toBe(1)

  const shown = await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready
    const [notification] = await registration.getNotifications()
    if (notification === undefined) return null
    return {
      title: notification.title,
      body: notification.body,
      data: notification.data as { kind?: string; url?: string },
    }
  })
  expect(shown).toEqual({
    title: "Alpha rollout",
    body: "Alpha · Alpha rollout",
    data: { kind: "escalation", url: `/intents/${intentId}` },
  })

  const worker = context.serviceWorkers()[0]
  if (worker === undefined) throw new Error("service worker target not found")
  const clicked = await worker.evaluate(async () => {
    const scope = globalThis as unknown as {
      registration: { getNotifications: () => Promise<Notification[]> }
      dispatchEvent: (event: Event) => boolean
    }
    const notifications = await scope.registration.getNotifications()
    const notification = notifications[0]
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

  await expect
    .poll(() => page.url())
    .toMatch(new RegExp(`/intents/${intentId}$`))
  expect(consoleErrors).toEqual([])
})

test("keeps the notification settings page free of horizontal overflow on a phone", async ({
  context,
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await installApi(context)
  await page.goto("/settings/notifications")

  await expect(page.getByRole("heading", { name: "Настройки уведомлений" })).toBeVisible()
  await expect(page.getByRole("checkbox", { name: "В приложении" })).toHaveCount(4)
  await expect(page.getByRole("table")).toHaveCount(0)
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  )
  expect(overflow).toBe(false)
})
