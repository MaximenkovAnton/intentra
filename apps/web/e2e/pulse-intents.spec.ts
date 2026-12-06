import { expect, test } from "@playwright/test"
import { collectConsoleErrors, expectNoConsoleErrors, installPulseApi, intentId, userId } from "./support/pulse"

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
