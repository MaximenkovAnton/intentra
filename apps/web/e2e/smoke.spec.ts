import { expect, test } from "@playwright/test"
import type { Page, Route } from "@playwright/test"
import { activeNotifications, platformWorkView } from "./support/pulse"

const user = {
  id: "00000000-0000-4000-8000-000000000002",
  email: "ada@example.com",
  name: "Ada Lovelace",
  avatarUrl: null,
  locale: "ru",
  isAdmin: false,
}

const projectHealth = {
  state: "missing_runner" as const,
  onlineRunners: 0,
  totalRunners: 0,
  activeJobs: 0,
  failedChecks: 0,
}

const project = {
  id: "00000000-0000-4000-8000-000000000001",
  key: "alpha",
  name: "Alpha",
  description: null,
  repoUrl: null,
  defaultBranch: "main",
  createdBy: "00000000-0000-4000-8000-000000000002",
  createdAt: "2026-01-01T00:00:00.000Z",
  archivedAt: null,
  lastActivityAt: "2026-01-01T00:00:00.000Z",
  health: projectHealth,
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

test("opens the public landing, returns to the protected path and logs out", async ({ page }) => {
  let signedIn = false
  await page.route("**/api/auth/me", (route) =>
    signedIn
      ? json(route, user)
      : json(route, { code: "AUTH_REQUIRED", message: "Authentication required" }, 401),
  )
  await page.route("**/api/me/context*", (route) =>
    json(route, {
      user,
      workspaces: [{ key: "platform", name: "Платформа", role: "owner" }],
      activeWorkspace: { key: "platform", name: "Платформа", role: "owner" },
      activeProject: { key: "alpha", name: "Alpha", role: "owner" },
      projects: [
        {
          ...project,
          role: "owner",
          counts: { intents: 0, openIntents: 0, members: 1, runners: 0, openEscalations: 0 },
        },
      ],
    }),
  )
  await page.route(/\/api\/events(\?.*)?$/, (route) =>
    route.fulfill({
      status: 200,
      headers: { "content-type": "text/event-stream", "cache-control": "no-cache" },
      body: ": ok\n\n",
    }),
  )
  await page.route("**/api/intents*", (route) =>
    json(route, { items: [], nextCursor: null }),
  )
  await page.route("**/api/notifications/unread-count*", (route) => json(route, { count: 0 }))
  await page.route("**/api/notifications*", (route) =>
    json(route, { items: [], nextCursor: null, unreadCount: 0 }),
  )
  await page.route("**/api/today*", (route) =>
    json(route, {
      project: { key: "alpha", name: "Alpha", role: "owner" },
      requiresYou: { escalations: [], awaitingAcceptance: [] },
      inMotion: [],
      runners: [],
      week: { days: [], total: 0 },
    }),
  )
  await page.route("**/api/projects", (route) =>
    json(route, { items: [project], nextCursor: null }),
  )
  await page.route("**/api/workspaces/platform/work*", (route) => json(route, platformWorkView()))
  await page.route("**/api/projects/alpha/members", (route) =>
    json(route, {
      items: [
        {
          userId: user.id,
          email: user.email,
          name: user.name,
          role: "owner",
          createdAt: "2026-01-01T00:00:00.000Z",
        },
      ],
      nextCursor: null,
    }),
  )
  await page.route(/\/api\/auth\/login(\?.*)?$/, (route) => {
    signedIn = true
    return route.fulfill({ status: 302, headers: { location: "/work" } })
  })
  await page.route("**/api/auth/logout", (route) =>
    json(route, { redirectUrl: "/login?logged-out=1" }),
  )

  await page.goto("/")
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: "Скажите, что нужно. Получите проверенный код.",
    }),
  ).toBeVisible()

  await page.goto("/work")
  await expect(page).toHaveURL(/\/login\?returnTo=%2Fwork/)
  await expect(page.getByRole("heading", { name: "Вход в Intentra" })).toBeVisible()
  const signIn = page.getByRole("link", { name: "Войти через Pocket ID" })
  await expect(signIn).toHaveAttribute("href", "/api/auth/login?redirect=%2Fwork")
  await signIn.click()

  await expect(page).toHaveURL(/\/work(\?.*)?$/)
  await expect(page.getByRole("heading", { name: "Работа" })).toBeVisible()

  await page.getByRole("button", { name: /Меню пользователя/ }).click()
  await page.getByRole("link", { name: "Настройки" }).click()
  await expect(page.getByRole("heading", { name: "Настройки", level: 1 })).toBeVisible()
  await page.getByRole("button", { name: "English" }).click()
  await page.goto("/work")
  await expect(page.getByRole("heading", { name: "Work" })).toBeVisible()

  await page.getByRole("button", { name: "User menu" }).click()
  await page.getByRole("button", { name: "Sign out" }).click()
  await expect(page).toHaveURL(/logged-out=1/)
})

test("shows the shell at 1280, 900 and 390 and restores the scroll", async ({ page }) => {
  const consoleErrors = collectConsoleErrors(page)
  const manyProjects = Array.from({ length: 40 }, (_, index) => ({
    ...project,
    id: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
    key: `project-${index}`,
    name: `Project ${index}`,
  }))
  await page.route("**/api/auth/me", (route) => json(route, user))
  await page.route("**/api/me/context*", (route) =>
    json(route, {
      user,
      workspaces: [{ key: "platform", name: "Платформа", role: "owner" }],
      activeWorkspace: { key: "platform", name: "Платформа", role: "owner" },
      activeProject: { key: "project-0", name: "Project 0", role: "owner" },
      projects: manyProjects.map((entry) => ({
        ...entry,
        role: "owner",
        counts: { intents: 0, openIntents: 0, members: 1, runners: 0, openEscalations: 0 },
      })),
    }),
  )
  await page.route(/\/api\/events(\?.*)?$/, (route) =>
    route.fulfill({
      status: 200,
      headers: { "content-type": "text/event-stream", "cache-control": "no-cache" },
      body: ": ok\n\n",
    }),
  )
  await page.route("**/api/intents*", (route) =>
    json(route, { items: [], nextCursor: null }),
  )
  await page.route("**/api/notifications/unread-count*", (route) => json(route, { count: 0 }))
  await page.route("**/api/notifications*", (route) =>
    json(route, { items: [], nextCursor: null, unreadCount: 0 }),
  )
  await page.route("**/api/workspaces/*/notifications/active", (route) =>
    json(route, activeNotifications),
  )
  await page.route("**/api/today*", (route) =>
    json(route, {
      project: { key: "project-0", name: "Project 0", role: "owner" },
      requiresYou: { escalations: [], awaitingAcceptance: [] },
      inMotion: [],
      runners: [],
      week: { days: [], total: 0 },
    }),
  )
  await page.route("**/api/projects", (route) =>
    json(route, { items: manyProjects, nextCursor: null }),
  )
  await page.route("**/api/runners", (route) =>
    json(route, { items: [], nextCursor: null }),
  )
  await page.route(/\/api\/projects\/[^/]+\/members$/, (route) =>
    json(route, { items: [], nextCursor: null }),
  )
  await page.route("**/api/workspaces/platform/work*", (route) => json(route, platformWorkView()))

  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto("/work")
  await expect(page.getByRole("heading", { name: "Работа" })).toBeVisible()
  await expect(page.locator(".p-shell__sidebar")).toBeVisible()
  await expect(page.locator(".p-shell__rail")).toBeHidden()
  await expect(page.locator(".p-shell__bottom")).toBeHidden()

  await page.setViewportSize({ width: 900, height: 800 })
  await expect(page.locator(".p-shell__rail")).toBeVisible()
  await expect(page.locator(".p-shell__sidebar")).toBeHidden()
  await expect(page.locator(".p-shell__bottom")).toBeHidden()

  await page.setViewportSize({ width: 390, height: 844 })
  await expect(page.locator(".p-shell__bottom")).toBeVisible()
  await expect(page.locator(".p-shell__sidebar")).toBeHidden()
  await expect(page.locator(".p-shell__rail")).toBeHidden()
  const slots = page.locator(".p-bottom-nav__link")
  await expect(slots).toHaveCount(5)
  const sizes = await slots.evaluateAll((nodes) =>
    nodes.map((node) => {
      const rect = node.getBoundingClientRect()
      return { width: rect.width, height: rect.height }
    }),
  )
  for (const size of sizes) {
    expect(size.width).toBeGreaterThanOrEqual(44)
    expect(size.height).toBeGreaterThanOrEqual(44)
  }

  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto("/projects")
  await expect(page.getByRole("heading", { name: "Проекты" })).toBeVisible()
  await page.evaluate(() => window.scrollTo(0, 600))
  await expect
    .poll(async () => page.evaluate(() => window.scrollY))
    .toBeGreaterThan(0)
  await page
    .locator("table.p-table tbody tr", { hasText: "Project 12" })
    .getByRole("link", { name: "Project 12" })
    .click()
  await expect(page).toHaveURL(/\/projects\/project-12/)
  await page.goBack()
  await expect(page.getByRole("heading", { name: "Проекты" })).toBeVisible()
  await expect
    .poll(async () => page.evaluate(() => window.scrollY))
    .toBeGreaterThan(0)

  expect(consoleErrors).toEqual([])
})
