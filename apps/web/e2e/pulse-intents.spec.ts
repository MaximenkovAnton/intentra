import { expect, test } from "@playwright/test"
import type { Route } from "@playwright/test"
import {
  collectConsoleErrors,
  expectNoConsoleErrors,
  installPulseApi,
  intent,
  intentId,
  teammateId,
  userId,
} from "./support/pulse"

type Author = { userId: string; name: string; avatarUrl: string | null }

type Item = {
  id?: string
  title?: string
  status?: string
  priority?: string
  author?: Author
  createdAt?: string
  acceptedAt?: string | null
  elapsedMs?: number
}

const item = (overrides: Item) => ({
  id: intentId,
  project: { key: "alpha", name: "Alpha" },
  title: "Хранить интенты",
  status: "planned",
  priority: "normal",
  author: { userId, name: "Ada Lovelace", avatarUrl: null },
  stage: { kind: "plan", status: "succeeded" },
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
  ...overrides,
})

const uuid = (index: number): string => `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`

const serve = async (
  page: Parameters<typeof installPulseApi>[0],
  items: ReturnType<typeof item>[],
): Promise<void> => {
  await page.route("**/api/intents*", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ items, nextCursor: null }),
    }),
  )
}

const reply = async (route: Route, body: unknown, status = 200): Promise<void> => {
  await route.fulfill({
    status,
    contentType: "application/json",
    body: JSON.stringify(body),
  })
}

const teammate = { userId: teammateId, name: "Alan Turing", avatarUrl: null }

test("keeps the toolbar sticky under the topbar", async ({ page }) => {
  const errors = collectConsoleErrors(page)
  await installPulseApi(page, { role: "owner", signedIn: true })
  await serve(
    page,
    Array.from({ length: 12 }, (_, index) =>
      item({ id: uuid(index + 1), title: `Намерение ${String(index + 1)}` }),
    ),
  )
  await page.goto("/intents")
  await expect(page.locator(".p-intent-row").first()).toBeVisible()

  const toolbar = page.locator(".p-intents-toolbar")
  const before = await toolbar.boundingBox()
  expect(before?.y ?? 0).toBeGreaterThanOrEqual(56)

  await page.evaluate(() => window.scrollTo(0, 1200))
  await expect
    .poll(async () => Math.round((await toolbar.boundingBox())?.y ?? -1))
    .toBe(56)
  await expect(toolbar).toBeVisible()

  expectNoConsoleErrors(errors)
})

test("keeps q, the state filter and the reveal height on Back", async ({ page }) => {
  const errors = collectConsoleErrors(page)
  await installPulseApi(page, { role: "owner", signedIn: true })
  await serve(page, [
    ...Array.from({ length: 3 }, (_, index) =>
      item({
        id: uuid(index + 1),
        title: `Строить сборку ${String(index + 1)}`,
        status: "building",
      }),
    ),
    ...Array.from({ length: 40 }, (_, index) =>
      item({
        id: uuid(index + 10),
        title: `Хранить интенты ${String(index + 1)}`,
        status: "accepted",
        acceptedAt: `2026-01-01T00:${String(index).padStart(2, "0")}:00.000Z`,
      }),
    ),
  ])

  await page.goto("/intents?q=Хранить&status=done")
  await expect(page.getByRole("heading", { name: "Завершённые" })).toBeVisible()
  await expect(page.getByText("Строить сборку 1")).toHaveCount(0)

  await expect
    .poll(
      async () => {
        await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
        return page.locator(".p-intent-row").count()
      },
      { timeout: 10_000 },
    )
    .toBe(40)
  await expect(page.getByText("Это все намерения")).toBeVisible()

  await page.evaluate(() => window.scrollTo(0, 0))
  await page.getByRole("link", { name: "Хранить интенты 40", exact: true }).click()
  await expect(page).toHaveURL(/\/intents\/[0-9a-f-]+$/)
  await expect(page.locator("#intent-title")).toBeVisible()

  await page.evaluate(() => {
    Reflect.deleteProperty(window, "IntersectionObserver")
  })
  await page.goBack()
  await expect(page).toHaveURL(/\/intents\?/)
  const decoded = decodeURIComponent(page.url())
  expect(decoded).toContain("q=Хранить")
  expect(decoded).toContain("status=done")
  await expect(page.getByLabel("Поиск по намерениям")).toHaveValue("Хранить")
  await expect(page.locator(".p-intent-row")).toHaveCount(40)
  await expect(page.getByText("Строить сборку 1")).toHaveCount(0)

  expectNoConsoleErrors(errors)
})

test("shows the empty and filtered-empty states honestly", async ({ page }) => {
  const errors = collectConsoleErrors(page)
  await installPulseApi(page, { role: "owner", signedIn: true })
  await serve(page, [])

  await page.goto("/intents")
  await expect(page.getByText("Пока ни одного намерения.")).toBeVisible()
  expect(await page.getByRole("button", { name: "Сбросить фильтры" }).count()).toBe(0)

  await page.goto("/intents?q=zzz")
  await expect(page.getByText("Ничего не найдено")).toBeVisible()
  await page.getByRole("button", { name: "Сбросить фильтры" }).click()
  await expect(page).toHaveURL(/\/intents$/)
  await expect(page.getByText("Пока ни одного намерения.")).toBeVisible()

  expectNoConsoleErrors(errors)
})

test("has no horizontal overflow at 390 px and wraps row titles", async ({ page }) => {
  const errors = collectConsoleErrors(page)
  await installPulseApi(page, { role: "owner", signedIn: true })
  await serve(page, [
    item({
      title:
        "Хранить интенты и их историю для всех проектов без потери данных и с полным аудитом решений",
    }),
  ])
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto("/intents")

  const title = page.locator(".p-intent-row__title").first()
  await expect(title).toBeVisible()

  const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth)
  expect(scrollWidth).toBeLessThanOrEqual(390)

  expect(await title.evaluate((element) => getComputedStyle(element).whiteSpace)).toBe("normal")
  const box = await title.boundingBox()
  expect(box?.height ?? 0).toBeGreaterThan(24)

  expectNoConsoleErrors(errors)
})

test("opens on my intents with the priority badge and shows a teammate under Все", async ({ page }) => {
  const errors = collectConsoleErrors(page)
  await installPulseApi(page, { role: "owner", signedIn: true })
  await serve(page, [
    item({ id: uuid(1), title: "Моё срочное намерение", priority: "urgent" }),
    item({
      id: uuid(2),
      title: "Намерение коллеги",
      priority: "high",
      author: teammate,
    }),
  ])
  await page.setViewportSize({ width: 1280, height: 1200 })
  await page.goto("/intents")

  const mine = page.locator(".p-intent-row", { hasText: "Моё срочное намерение" })
  await expect(mine).toBeVisible()
  await expect(mine.locator(".badge--danger")).toHaveText("Срочный")
  await expect(mine.getByText("Ada Lovelace")).toBeVisible()
  await expect(page.getByText("Намерение коллеги")).toHaveCount(0)

  await page.getByRole("button", { name: "Фильтры", exact: true }).click()
  await page.getByRole("button", { name: "Автор Мои" }).click()
  await page.getByRole("listbox", { name: "Автор" }).getByRole("option", { name: "Все" }).click()

  await expect(page.getByText("Намерение коллеги")).toBeVisible()
  await expect(page).toHaveURL(/[?&]author=all/)
  await expect(page.getByRole("dialog", { name: "Фильтры · 1" })).toBeVisible()
  await page.getByRole("button", { name: "Закрыть" }).click()
  await expect(page.getByRole("button", { name: "Фильтры · 1" })).toBeVisible()

  expectNoConsoleErrors(errors)
})

test("creates an urgent intent and changes its priority from the header", async ({ page }) => {
  const errors = collectConsoleErrors(page)
  await installPulseApi(page, { role: "owner", signedIn: true })
  const posts: unknown[] = []
  const patches: unknown[] = []
  let items: ReturnType<typeof item>[] = []

  await page.route(/\/api\/intents(\?.*)?$/, (route) =>
    reply(route, { items, nextCursor: null }),
  )
  await page.route("**/api/projects/alpha/intents", (route) => {
    if (route.request().method() !== "POST") return route.fallback()
    const body = route.request().postDataJSON() as {
      title: string
      statement: string
      priority: string
    }
    posts.push(body)
    items = [item({ id: intentId, title: body.title, priority: body.priority })]
    return reply(
      route,
      {
        ...intent,
        id: intentId,
        title: body.title,
        statement: body.statement,
        priority: body.priority,
        status: "draft",
      },
      201,
    )
  })
  await page.route(/\/api\/intents\/[0-9a-f-]+$/, (route) => {
    const card = items[0] ?? item({})
    if (route.request().method() === "PATCH") {
      const body = route.request().postDataJSON() as { priority: string }
      patches.push(body)
      items = [{ ...card, priority: body.priority }]
      return reply(route, { ...intent, id: card.id, title: card.title, priority: body.priority })
    }
    return reply(route, {
      intent: { ...intent, id: card.id, title: card.title, priority: card.priority },
      card: null,
      participants: [{ userId, name: "Ada Lovelace", avatarUrl: null, role: "owner" }],
      openEscalations: [],
    })
  })

  await page.goto("/intents")
  await expect(page.getByText("Пока ни одного намерения.")).toBeVisible()
  await page.locator("#main-content").getByRole("button", { name: "Новое намерение" }).click()
  await page.getByLabel("Название").fill("Срочная задача")
  await page.getByLabel("Намерение", { exact: true }).fill("Сделать это первым.")
  await page.getByRole("button", { name: "Приоритет Обычный" }).click()
  await page.getByRole("listbox", { name: "Приоритет" }).getByRole("option", { name: "Срочный" }).click()
  await page.getByRole("button", { name: "Создать интент" }).click()

  await expect.poll(() => posts).toEqual([
    { title: "Срочная задача", statement: "Сделать это первым.", priority: "urgent" },
  ])
  const row = page.locator(".p-intent-row", { hasText: "Срочная задача" })
  await expect(row).toBeVisible()
  await expect(row.locator(".badge--danger")).toHaveText("Срочный")

  await page.getByRole("link", { name: "Срочная задача" }).click()
  await expect(page).toHaveURL(/\/intents\/[0-9a-f-]+$/)
  await expect(page.getByRole("button", { name: "Приоритет Срочный" })).toBeVisible()

  await page.getByRole("button", { name: "Приоритет Срочный" }).click()
  await page.getByRole("listbox", { name: "Приоритет" }).getByRole("option", { name: "Высокий" }).click()

  await expect.poll(() => patches).toEqual([{ priority: "high" }])
  await expect(page.locator(".p-intent-header__meta").getByText("Высокий")).toBeVisible()
  await expect(page.getByRole("button", { name: "Приоритет Высокий" })).toBeVisible()

  expectNoConsoleErrors(errors)
})
