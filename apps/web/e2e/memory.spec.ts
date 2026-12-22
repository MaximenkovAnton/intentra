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
  workspaceKey: "platform",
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

const SSE_HEADERS = { "content-type": "text/event-stream", "cache-control": "no-cache" }

const installApi = async (
  page: Page,
  options: {
    study?: () => StudyOverview
    claims?: () => readonly (typeof claim)[]
    events?: (route: Route) => Promise<void> | void
  } = {},
): Promise<void> => {
  await page.route("**/favicon.ico", (route) => route.fulfill({ status: 204, body: "" }))
  await page.route(/\/api\/events(\?.*)?$/, async (route) => {
    if (options.events !== undefined) {
      await options.events(route)
      return
    }
    await route.fulfill({ status: 200, headers: SSE_HEADERS, body: ": ok\n\n" })
  })
  await page.route("**/api/auth/me", (route) => json(route, user))
  await page.route("**/api/me/context*", (route) =>
    json(route, {
      user,
      workspaces: [{ key: "platform", name: "Платформа", role: "owner", projectCount: 1 }],
      activeWorkspace: { key: "platform", name: "Платформа", role: "owner", projectCount: 1 },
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
  await page.route("**/api/workspaces/platform/work*", (route) =>
    json(route, { attention: [], queue: { runners: [] } }),
  )
  await page.route("**/api/notifications/unread-count*", (route) => json(route, { count: 0 }))
  await page.route("**/api/notifications*", (route) =>
    json(route, { items: [], nextCursor: null, unreadCount: 0 }),
  )
  await page.route("**/api/workspaces/*/notifications/active", (route) =>
    json(route, {
      items: [],
      total: 0,
      generatedAt: "2026-01-05T10:00:00.000Z",
    }),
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
  await page.route("**/api/projects/alpha/sources", (route) =>
    json(route, { mode: "empty", paths: [] }),
  )
  await page.route("**/api/projects/alpha/study", (route) =>
    json(route, options.study?.() ?? defaultStudy),
  )
  await page.route("**/api/workspaces/platform/memory", (route) =>
    json(route, { claims: [claim], decisions: [] }),
  )
  await page.route("**/api/workspaces/platform/memory/search*", (route) =>
    json(route, {
      items: [
        {
          id: claim.id,
          kind: "fact",
          projectId: project.id,
          text: claim.statement,
          score: 0.9,
          meta: { status: "fresh", createdAt: claim.createdAt },
        },
      ],
      degraded: false,
    }),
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
  await expect(page.getByRole("heading", { name: "Память", level: 1 })).toBeVisible()
  const crumbs = page.getByRole("navigation", { name: "Навигационная цепочка" })
  await expect(crumbs.getByText("Alpha")).toBeVisible()
  await expect(page.getByText("The embedding cache returns a hit")).toBeVisible()
  const study = page.getByRole("region", { name: "Изучение проекта" })
  await expect(study).toBeVisible()
  await expect(study.getByText("Ещё не запускалось")).toBeVisible()
  await expect(study.getByText("Нет подключённого runner’а")).toBeVisible()
  const studyRefresh = study.getByRole("button", { name: "Обновить изучение" })
  await expect(studyRefresh).toBeVisible()
  await expect(studyRefresh).toBeDisabled()
  const studyRefreshBox = await studyRefresh.boundingBox()
  expect(studyRefreshBox?.height ?? 0).toBeGreaterThanOrEqual(44)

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
  expect(Math.round(closeBox?.width ?? 0)).toBeGreaterThanOrEqual(44)
  expect(Math.round(closeBox?.height ?? 0)).toBeGreaterThanOrEqual(44)
  await page.keyboard.press("Escape")
  await expect(dialog).not.toBeVisible()
}

const assertWorkspaceMemoryLayout = async (
  page: Page,
  width: number,
  height: number,
): Promise<void> => {
  await page.setViewportSize({ width, height })
  await page.goto("/memory")
  await expect(page.getByRole("heading", { name: "Память", level: 1 })).toBeVisible()
  await expect(page.getByText("Пространство: Платформа")).toBeVisible()
  await expect(page.getByRole("link", { name: "Все", exact: true })).toBeVisible()
  await expect(page.getByText("The embedding cache returns a hit")).toBeVisible()

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  )
  expect(overflow).toBeLessThanOrEqual(0)
  expect(overflow).toBe(0)
}

const eventFrame = (type: "stage.updated" | "memory.updated") =>
  JSON.stringify({
    id: `evt-${type}`,
    type,
    projectId: project.id,
    at: "2026-01-01T00:00:00.000Z",
  })

test("shows the latest study state and new claims without a reload", async ({ page }) => {
  const consoleErrors = collectConsoleErrors(page)
  let study = studyWith("waiting_runner", "clarifying", { kind: "research", status: "pending" })
  let claims: (typeof claim)[] = []
  let eventsRequested = (): void => undefined
  const requested = new Promise<void>((resolve) => {
    eventsRequested = resolve
  })
  let releaseEvents = (): void => undefined
  const release = new Promise<void>((resolve) => {
    releaseEvents = resolve
  })
  let delivered = false
  await installApi(page, {
    study: () => study,
    claims: () => claims,
    events: async (route) => {
      eventsRequested()
      if (delivered) {
        await route.fulfill({ status: 200, headers: SSE_HEADERS, body: ": ok\n\n" })
        return
      }
      await release
      delivered = true
      await route.fulfill({
        status: 200,
        headers: SSE_HEADERS,
        body: [
          "event: stage.updated",
          `data: ${eventFrame("stage.updated")}`,
          "",
          "event: memory.updated",
          `data: ${eventFrame("memory.updated")}`,
          "",
          "",
        ].join("\n"),
      })
    },
  })
  await page.goto("/memory?project=alpha")

  const section = page.getByRole("region", { name: "Изучение проекта" })
  await expect(section.getByText("Ждёт runner, привязанный к проекту")).toBeVisible()
  await expect(section.getByText("Текущий этап: Исследование · Ожидает")).toBeVisible()
  await expect(page.getByText("The embedding cache returns a hit")).toHaveCount(0)
  await requested
  await page.evaluate(() => {
    const target = window as unknown as { __noReload?: boolean }
    target.__noReload = true
  })

  study = studyWith("researching", "building", { kind: "research", status: "running" })
  claims = [claim]
  releaseEvents()
  await expect(section.getByText("Изучает репозиторий")).toBeVisible()
  await expect(section.getByText("Текущий этап: Исследование · Выполняется")).toBeVisible()
  await expect(page.getByText("The embedding cache returns a hit")).toBeVisible()
  expect(
    await page.evaluate(() => (window as unknown as { __noReload?: boolean }).__noReload),
  ).toBe(true)

  expect(consoleErrors).toEqual([])
})

test("shows awaiting acceptance with the review stage", async ({ page }) => {
  const consoleErrors = collectConsoleErrors(page)
  await installApi(page, {
    study: () =>
      studyWith("awaiting_acceptance", "awaiting_acceptance", {
        kind: "review",
        status: "succeeded",
      }),
  })
  await page.goto("/memory?project=alpha")

  const section = page.getByRole("region", { name: "Изучение проекта" })
  await expect(section.getByText("Ждёт приёмки")).toBeVisible()
  await expect(section.getByText("Текущий этап: Проверка · Успешно")).toBeVisible()
  expect(consoleErrors).toEqual([])
})

for (const reason of [
  "the project has no repository",
  "the repository has no readable file",
]) {
  test(`shows a failed study with the reason ${reason}`, async ({ page }) => {
    const consoleErrors = collectConsoleErrors(page)
    await installApi(page, {
      study: () =>
        studyWith(
          "failed",
          "clarifying",
          { kind: "research", status: "failed" },
          reason,
        ),
    })
    await page.goto("/memory?project=alpha")

    const section = page.getByRole("region", { name: "Изучение проекта" })
    await expect(section.getByText("Завершилось с ошибкой")).toBeVisible()
    await expect(section.getByText(`Причина: ${reason}`)).toBeVisible()
    expect(consoleErrors).toEqual([])
  })
}

test("searches across the workspace through the workspace memory endpoint", async ({ page }) => {
  await installApi(page)
  await page.goto("/memory")
  await expect(page.getByRole("heading", { name: "Память", level: 1 })).toBeVisible()

  await page.getByRole("textbox", { name: "Поиск по памяти" }).fill("embedding")
  await expect(page.getByText("Найдено: 1")).toBeVisible()
  await expect(page.getByText("The embedding cache returns a hit").first()).toBeVisible()
})

test("keeps the memory surface usable on a phone", async ({ page }) => {
  const consoleErrors = collectConsoleErrors(page)
  await installApi(page)

  await assertPhoneLayout(page, 390, 844)
  await assertPhoneLayout(page, 320, 568)
  await assertWorkspaceMemoryLayout(page, 390, 844)
  await assertWorkspaceMemoryLayout(page, 320, 568)

  expect(consoleErrors).toEqual([])
})
