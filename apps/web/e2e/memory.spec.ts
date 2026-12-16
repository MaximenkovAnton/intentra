import { expect, test } from "@playwright/test"
import type { Page, Route } from "@playwright/test"

const user = {
  id: "00000000-0000-4000-8000-000000000002",
  email: "ada@example.com",
  name: "Ada Lovelace",
  avatarUrl: null,
  locale: "ru",
  isAdmin: false,
}

const project = {
  id: "00000000-0000-4000-8000-000000000001",
  key: "alpha",
  name: "Alpha",
  description: null,
  repoUrl: null,
  defaultBranch: "main",
  createdBy: user.id,
  createdAt: "2026-01-01T00:00:00.000Z",
  archivedAt: null,
}

const claim = {
  id: "00000000-0000-4000-8000-000000000021",
  projectId: project.id,
  intentId: null,
  key: "embedding-cache",
  statement: "The embedding cache returns a hit",
  probe: { type: "test", spec: "test/memory-read.test.ts" },
  expected: "the probe passes",
  status: "fresh",
  codeRef: { path: "apps/api/src/memory/search.ts", symbol: "search", blobSha: "sha-fresh" },
  verifiedBy: "runner-1",
  verifiedAt: "2026-11-26T10:00:00.000Z",
  commit: "commit-a",
  blobSha: "sha-fresh",
  createdAt: "2026-11-26T10:00:00.000Z",
  updatedAt: "2026-11-26T10:00:00.000Z",
}

type StudyState =
  | "none"
  | "waiting_runner"
  | "researching"
  | "reviewing"
  | "awaiting_acceptance"
  | "accepted"
  | "rejected"
  | "failed"

type StudyOverview = {
  run: {
    intentId: string | null
    intentStatus: string | null
    state: StudyState
    stage: { kind: "research" | "review"; status: "pending" | "running" | "succeeded" | "failed" } | null
    reason: string | null
    updatedAt: string | null
  }
  sources: { mode: "empty" | "whole" | "paths"; paths: string[] }
  runnerOnline: boolean
  canRefresh: boolean
  refreshBlockedBy: string[]
}

const defaultStudy: StudyOverview = {
  run: {
    intentId: null,
    intentStatus: null,
    state: "none",
    stage: null,
    reason: null,
    updatedAt: null,
  },
  sources: { mode: "empty", paths: [] },
  runnerOnline: false,
  canRefresh: false,
  refreshBlockedBy: ["no_runner", "no_source"],
}

const studyWith = (
  state: StudyState,
  intentStatus: string,
  stage: StudyOverview["run"]["stage"],
  reason: string | null = null,
): StudyOverview => ({
  ...defaultStudy,
  run: {
    intentId: "00000000-0000-4000-8000-000000000031",
    intentStatus,
    state,
    stage,
    reason,
    updatedAt: "2026-01-01T00:02:00.000Z",
  },
})

const json = (route: Route, body: unknown, status = 200) =>
  route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) })

const installApi = async (
  page: Page,
  options: {
    study?: () => StudyOverview
    claims?: () => readonly (typeof claim)[]
  } = {},
): Promise<void> => {
  await page.route("**/favicon.ico", (route) => route.fulfill({ status: 204, body: "" }))
  await page.route(/\/api\/events(\?.*)?$/, (route) =>
    route.fulfill({
      status: 200,
      headers: { "content-type": "text/event-stream", "cache-control": "no-cache" },
      body: ": ok\n\n",
    }),
  )
  await page.route("**/api/auth/me", (route) => json(route, user))
  await page.route("**/api/me/context*", (route) =>
    json(route, {
      user,
      activeProject: { key: "alpha", name: "Alpha", role: "owner" },
      projects: [
        {
          ...project,
          role: "owner",
          counts: { intents: 1, members: 1, runners: 0, openEscalations: 0 },
        },
      ],
    }),
  )
  await page.route("**/api/notifications/unread-count", (route) => json(route, { count: 0 }))
  await page.route("**/api/notifications*", (route) =>
    json(route, { items: [], nextCursor: null, unreadCount: 0 }),
  )
  await page.route("**/api/projects/alpha/members", (route) =>
    json(route, {
      items: [{ ...user, userId: user.id, role: "owner", createdAt: "2026-01-01T00:00:00.000Z" }],
      nextCursor: null,
    }),
  )
  await page.route("**/api/projects/alpha/memory/bundle", (route) =>
    json(route, { claims: options.claims?.() ?? [claim], decisions: [] }),
  )
  await page.route("**/api/projects/alpha/memory/sources", (route) =>
    json(route, { mode: "empty", paths: [] }),
  )
  await page.route("**/api/projects/alpha/study", (route) =>
    json(route, options.study?.() ?? defaultStudy),
  )
  await page.route("**/api/projects/alpha/memory/graph", (route) =>
    json(route, { nodes: [], edges: [], updatedAt: "2026-11-26T10:00:00.000Z" }),
  )
  await page.route("**/api/memory/health", (route) =>
    json(route, {
      degraded: false,
      services: [
        { service: "falkordb", ok: true, since: "2026-11-26T10:00:00.000Z", error: null },
        { service: "qdrant", ok: true, since: "2026-11-26T10:00:00.000Z", error: null },
        { service: "ollama", ok: true, since: "2026-11-26T10:00:00.000Z", error: null },
      ],
    }),
  )
  await page.route("**/api/projects/alpha", (route) => json(route, project))
  await page.route("**/api/projects", (route) =>
    json(route, { items: [project], nextCursor: null }),
  )
  await page.route(/\/api\/projects\/alpha\/memory\/search(\?.*)?$/, (route) =>
    json(route, { items: [], degraded: false }),
  )
}

const collectConsoleErrors = (page: Page): string[] => {
  const errors: string[] = []
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text())
  })
  page.on("pageerror", (error) => errors.push(error.message))
  return errors
}

const assertPhoneLayout = async (page: Page, width: number, height: number): Promise<void> => {
  await page.setViewportSize({ width, height })
  await page.goto("/memory?project=alpha")
  await expect(page.getByRole("heading", { name: "Alpha", level: 1 })).toBeVisible()
  await expect(page.getByText("The embedding cache returns a hit")).toBeVisible()

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  )
  expect(overflow).toBeLessThanOrEqual(0)
  expect(overflow).toBe(0)

  const search = page.getByRole("textbox", { name: "Поиск по памяти" })
  const searchBox = await search.boundingBox()
  expect(searchBox?.height ?? 0).toBeGreaterThanOrEqual(44)

  await page.getByRole("button", { name: "Почему так" }).first().click()
  const dialog = page.getByRole("dialog")
  await expect(dialog).toBeVisible()
  const close = page.getByRole("button", { name: "Закрыть" })
  const closeBox = await close.boundingBox()
  expect(closeBox?.width ?? 0).toBeGreaterThanOrEqual(44)
  expect(closeBox?.height ?? 0).toBeGreaterThanOrEqual(44)
  await page.keyboard.press("Escape")
  await expect(dialog).not.toBeVisible()
}

const assertProjectListLayout = async (
  page: Page,
  width: number,
  height: number,
): Promise<void> => {
  await page.setViewportSize({ width, height })
  await page.goto("/memory")
  await expect(page.getByRole("heading", { name: "Память", level: 1 })).toBeVisible()
  await expect(page.getByRole("link", { name: "Alpha" })).toBeVisible()

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  )
  expect(overflow).toBeLessThanOrEqual(0)
  expect(overflow).toBe(0)
}

const installFakeEventSource = async (page: Page): Promise<void> => {
  await page.addInitScript(() => {
    class TestEventSource {
      onopen: (() => void) | null = null
      onerror: (() => void) | null = null
      readonly listeners = new Map<string, Array<(event: MessageEvent<string>) => void>>()
      constructor() {
        const target = window as unknown as {
          __emitSse?: (type: string, data: string) => void
        }
        target.__emitSse = (type, data) => {
          for (const listener of this.listeners.get(type) ?? []) {
            listener(new MessageEvent<string>(type, { data }))
          }
        }
        queueMicrotask(() => this.onopen?.())
      }
      addEventListener(type: string, listener: (event: MessageEvent<string>) => void): void {
        const current = this.listeners.get(type) ?? []
        current.push(listener)
        this.listeners.set(type, current)
      }
      close(): void {}
    }
    Object.defineProperty(window, "EventSource", {
      configurable: true,
      value: TestEventSource,
    })
  })
}

const emitSse = async (page: Page, type: string, projectId: string): Promise<void> => {
  await page.evaluate(
    ({ type, projectId }) => {
      const target = window as unknown as {
        __emitSse?: (type: string, data: string) => void
      }
      target.__emitSse?.(
        type,
        JSON.stringify({ id: `evt-${type}`, type, projectId, at: "2026-01-01T00:00:00.000Z" }),
      )
    },
    { type, projectId },
  )
}

test("shows the latest study state and new claims without a reload", async ({ page }) => {
  const consoleErrors = collectConsoleErrors(page)
  let study = studyWith("waiting_runner", "clarifying", { kind: "research", status: "pending" })
  let claims: (typeof claim)[] = []
  await installApi(page, { study: () => study, claims: () => claims })
  await installFakeEventSource(page)
  await page.goto("/memory?project=alpha")

  const section = page.getByRole("region", { name: "Изучение проекта" })
  await expect(section.getByText("Ждёт runner, привязанный к проекту")).toBeVisible()
  await expect(section.getByText("Текущий этап: Исследование · Ожидает")).toBeVisible()
  await page.waitForFunction(
    () => typeof (window as unknown as { __emitSse?: unknown }).__emitSse === "function",
  )
  await page.evaluate(() => {
    const target = window as unknown as { __noReload?: boolean }
    target.__noReload = true
  })

  study = studyWith("researching", "building", { kind: "research", status: "running" })
  claims = [claim]
  await emitSse(page, "stage.updated", project.id)
  await emitSse(page, "memory.updated", project.id)
  await expect(section.getByText("Изучает репозиторий")).toBeVisible()
  await expect(section.getByText("Текущий этап: Исследование · Выполняется")).toBeVisible()
  await expect(page.getByText("The embedding cache returns a hit")).toBeVisible()
  expect(
    await page.evaluate(() => (window as unknown as { __noReload?: boolean }).__noReload),
  ).toBe(true)

  study = studyWith("awaiting_acceptance", "awaiting_acceptance", {
    kind: "review",
    status: "succeeded",
  })
  await emitSse(page, "stage.updated", project.id)
  await expect(section.getByText("Ждёт приёмки")).toBeVisible()
  await expect(section.getByText("Текущий этап: Проверка · Успешно")).toBeVisible()

  study = studyWith(
    "failed",
    "clarifying",
    { kind: "research", status: "failed" },
    "the project has no repository",
  )
  await emitSse(page, "stage.updated", project.id)
  await expect(section.getByText("Завершилось с ошибкой")).toBeVisible()
  await expect(section.getByText("Причина: the project has no repository")).toBeVisible()

  study = studyWith(
    "failed",
    "clarifying",
    { kind: "research", status: "failed" },
    "the repository has no readable file",
  )
  await emitSse(page, "stage.updated", project.id)
  await expect(section.getByText("Причина: the repository has no readable file")).toBeVisible()

  expect(consoleErrors).toEqual([])
})

test("keeps the memory surface usable on a phone", async ({ page }) => {
  const consoleErrors = collectConsoleErrors(page)
  await installApi(page)

  await assertPhoneLayout(page, 390, 844)
  await assertPhoneLayout(page, 320, 568)
  await assertProjectListLayout(page, 390, 844)
  await assertProjectListLayout(page, 320, 568)

  expect(consoleErrors).toEqual([])
})
