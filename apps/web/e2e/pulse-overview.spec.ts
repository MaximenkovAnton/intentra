import { expect, test } from "@playwright/test"
import type { Page, Route } from "@playwright/test"
import { escalation, installPulseApi, intentId, runner } from "./support/pulse"

const json = (route: Route, body: unknown) =>
  route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) })

type SummaryOverrides = {
  id?: string
  title?: string
  status?: string
  stage?: { kind: string; status: string } | null
  acceptedAt?: string | null
  project?: { key: string; name: string }
}

const summary = (overrides: SummaryOverrides = {}) => ({
  id: intentId,
  project: { key: "alpha", name: "Alpha" },
  title: "Хранить интенты",
  status: "building",
  stage: { kind: "build", status: "running" },
  runner: { id: runner.id, name: runner.name },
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

const accepted = [
  summary({ id: "00000000-0000-4000-8000-000000000101", title: "Результат A", status: "accepted", stage: null, acceptedAt: "2026-01-04T10:00:00.000Z" }),
  summary({ id: "00000000-0000-4000-8000-000000000102", title: "Результат B", status: "accepted", stage: null, acceptedAt: "2026-01-03T10:00:00.000Z" }),
  summary({ id: "00000000-0000-4000-8000-000000000103", title: "Результат C", status: "accepted", stage: null, acceptedAt: "2026-01-02T10:00:00.000Z" }),
]

const unbroken = (length: number): string => "X".repeat(length)

const longToken = {
  projectName: unbroken(120),
  intentTitle: unbroken(200),
  question: unbroken(200),
  context: unbroken(200),
}

const serveOverview = async (page: Page, long = false): Promise<void> => {
  const projectName = long ? longToken.projectName : "Alpha"
  const title = (short: string): string => (long ? longToken.intentTitle : short)
  await installPulseApi(page, { role: "owner", signedIn: true })
  await page.route("**/api/today*", (route) =>
    json(route, {
      project: { key: "alpha", name: projectName, role: "owner" },
      requiresYou: {
        escalations: [
          {
            ...escalation,
            intentTitle: title("Ответить на вопрос"),
            question: long ? longToken.question : escalation.question,
            context: long ? longToken.context : escalation.context,
          },
        ],
        awaitingAcceptance: [
          summary({
            title: title("Принять UI"),
            project: { key: "alpha", name: projectName },
            status: "awaiting_acceptance",
            stage: null,
          }),
        ],
      },
      inMotion: [summary({ title: title("Собирать UI") })],
      runners: [runner],
      week: { days: [], total: 0 },
    }),
  )
  await page.route("**/api/intents*", (route) =>
    json(route, {
      items: accepted.map((item) =>
        long ? { ...item, project: { key: "alpha", name: projectName }, title: longToken.intentTitle } : item,
      ),
      nextCursor: null,
    }),
  )
}

const expectNoViewportOverflow = async (page: Page): Promise<void> => {
  const offenders = await page.evaluate(() => {
    const limit = document.documentElement.clientWidth
    return [...document.querySelectorAll("body *")].flatMap((element) => {
      const rect = element.getBoundingClientRect()
      if (rect.width === 0 || rect.height === 0) return []
      if (getComputedStyle(element).visibility === "hidden") return []
      if (rect.right <= limit) return []
      return [
        `${element.tagName.toLowerCase()}.${String(element.className)} right=${String(Math.round(rect.right))}`,
      ]
    })
  })
  expect(offenders).toEqual([])
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    ),
  ).toBe(true)
}

test("renders the three zones from the today and accepted read models", async ({ page }) => {
  await serveOverview(page)
  await page.goto("/overview")

  await expect(page.getByRole("heading", { name: "Требует внимания" })).toBeVisible()
  await expect(page.getByRole("heading", { name: "В работе" })).toBeVisible()
  await expect(page.getByRole("heading", { name: "Состояние системы" })).toBeVisible()
  await expect(page.getByRole("heading", { name: "Последние результаты" })).toBeVisible()

  const attention = page.locator('section[aria-labelledby="overview-attention"]')
  await expect(attention.getByRole("article")).toHaveCount(2)

  const work = page.locator('section[aria-labelledby="overview-work"]')
  await expect(work.getByRole("link", { name: "Собирать UI" })).toBeVisible()
  await expect(work.locator("[data-dot]")).toHaveCount(10)

  const system = page.locator('section[aria-labelledby="overview-system"]')
  await expect(
    system.locator(".p-overview__metric", { hasText: "В сети" }).getByText("1"),
  ).toBeVisible()

  const results = page.locator('section[aria-labelledby="overview-results"]')
  for (const title of ["Результат A", "Результат B", "Результат C"]) {
    await expect(results.getByRole("link", { name: title })).toBeVisible()
  }
})

test("keeps the overview inside a 390 px viewport", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await serveOverview(page)
  await page.goto("/overview")
  await expect(page.getByRole("heading", { name: "Требует внимания" })).toBeVisible()
  await expect(page.getByRole("link", { name: "Результат A" })).toBeVisible()
  await expectNoViewportOverflow(page)

  await serveOverview(page, true)
  await page.goto("/overview")
  await expect(page.getByRole("heading", { name: "Требует внимания" })).toBeVisible()
  await expect(
    page.locator('section[aria-labelledby="overview-attention"]').getByRole("article"),
  ).toHaveCount(2)
  await expect(
    page.locator('section[aria-labelledby="overview-results"] .p-overview__result'),
  ).toHaveCount(3)
  await expectNoViewportOverflow(page)
})
