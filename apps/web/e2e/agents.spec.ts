import AxeBuilder from "@axe-core/playwright"
import { expect, test } from "@playwright/test"
import type { Page } from "@playwright/test"
import { agent, fallbackAgent, installPulseApi } from "./support/pulse"

const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]

const documentWidth = async (page: Page) =>
  page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }))

for (const width of [390, 768, 1200]) {
  test(`keeps the catalogue free of horizontal scroll at ${String(width)} px`, async ({ page }) => {
    await installPulseApi(page, { isAdmin: true })
    await page.setViewportSize({ width, height: 900 })
    await page.goto("/agents")

    await expect(page.getByRole("heading", { name: "Агенты", level: 1 })).toBeVisible()
    await expect(page.getByText("Java dev")).toBeVisible()
    await expect(page.locator(".p-intent-row")).toHaveCount(2)

    const metrics = await documentWidth(page)
    expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth)

    if (width === 390) {
      await page.getByRole("button", { name: "Показать детали" }).first().click()
      await expect(page.getByText("java-dev")).toBeVisible()
      const detailMetrics = await documentWidth(page)
      expect(detailMetrics.scrollWidth).toBeLessThanOrEqual(detailMetrics.clientWidth)
      await page.getByRole("button", { name: "Добавить агента" }).click()
      await expect(page.getByRole("dialog", { name: "Новый агент" })).toBeVisible()
      const sheetMetrics = await documentWidth(page)
      expect(sheetMetrics.scrollWidth).toBeLessThanOrEqual(sheetMetrics.clientWidth)
      await page.keyboard.press("Escape")
    }
  })
}

for (const width of [390, 768, 1200]) {
  for (const language of ["ru", "en"] as const) {
    test(`has no axe violations on the agent team screen at ${String(width)} px in ${language.toUpperCase()}`, async ({
      page,
    }) => {
      await page.addInitScript((value) => {
        localStorage.setItem("intentra.language", value)
      }, language)
      await installPulseApi(page, { isAdmin: true })
      await page.setViewportSize({ width, height: 900 })
      await page.goto("/agents")

      const heading = language === "ru" ? "Агенты" : "Agents"
      await expect(page.getByRole("heading", { name: heading, level: 1 })).toBeVisible()
      await expect(
        page.getByRole("tab", { name: language === "ru" ? "Агенты" : "Agents" }),
      ).toBeVisible()
      expect(
        await page.evaluate(() => window.localStorage.getItem("intentra.language")),
      ).toBe(language)

      const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze()
      expect(
        results.violations.map(
          (violation) =>
            `${violation.id}: ${violation.nodes.map((node) => node.target.join(" ")).join(", ")}`,
        ),
      ).toEqual([])
    })
  }
}

test("shows the catalogue entry to an instance admin and keeps five bottom slots", async ({
  page,
}) => {
  await installPulseApi(page, { isAdmin: true })
  await page.goto("/work")

  const sidebar = page.locator(".p-shell__sidebar")
  const entry = sidebar.getByRole("link", { name: "Агенты" })
  await expect(entry).toHaveAttribute("href", "/agents")

  await page.setViewportSize({ width: 390, height: 844 })
  await expect(page.locator(".p-bottom-nav__link")).toHaveCount(5)
  await expect(
    page.locator(".p-shell__bottom").getByRole("link", { name: "Агенты" }),
  ).toHaveCount(0)

  await page.setViewportSize({ width: 1200, height: 900 })
  await entry.click()
  await expect(page).toHaveURL(/\/agents$/)
  await expect(page.getByRole("heading", { name: "Агенты", level: 1 })).toBeVisible()
})

test("hides the catalogue from a non-admin and refuses the route", async ({ page }) => {
  await installPulseApi(page)
  await page.goto("/work")
  await expect(page.getByRole("heading", { name: "Работа", level: 1 })).toBeVisible()
  await expect(page.getByRole("link", { name: "Агенты" })).toHaveCount(0)

  await page.goto("/agents")
  await expect(page.getByRole("heading", { name: "Агенты", level: 1 })).toBeVisible()
  await expect(page.getByText("Нужны права администратора интентра.")).toBeVisible()
  await expect(page.getByRole("button", { name: "Добавить агента" })).toHaveCount(0)
  await expect(page.locator(".p-intent-row")).toHaveCount(0)
})

test("administrator creates, updates and deletes an agent through the catalogue", async ({
  page,
}) => {
  await installPulseApi(page, { isAdmin: true })
  type Call = { method: string; path: string; body: unknown }
  const calls: Call[] = []
  const created = {
    ...agent,
    id: "00000000-0000-4000-8000-000000000033",
    slug: "ts-dev",
    title: "TS dev",
    description: "TypeScript service developer",
    goal: "Write TypeScript services",
    stages: ["build"],
    stacks: ["typescript"],
    skillSlugs: ["spring-boot"],
  }
  let items = [agent, fallbackAgent]

  await page.route(/\/api\/admin\/agents(\/.*)?(\?.*)?$/, (route) => {
    const request = route.request()
    const path = new URL(request.url()).pathname
    const method = request.method()
    const body: unknown = request.postDataJSON()
    calls.push({ method, path, body })
    if (method === "POST") {
      items = [...items, created]
      return route.fulfill({
        status: 201,
        contentType: "application/json",
        body: JSON.stringify(created),
      })
    }
    if (method === "PATCH") {
      const id = path.split("/").at(-1)
      items = items.map((item) =>
        item.id === id ? { ...item, ...(body as Record<string, unknown>) } : item,
      )
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(items.find((item) => item.id === id)),
      })
    }
    if (method === "DELETE") {
      const id = path.split("/").at(-1)
      items = items.filter((item) => item.id !== id)
      return route.fulfill({ status: 204, body: "" })
    }
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ items, nextCursor: null }),
    })
  })

  await page.goto("/agents")
  await page.getByRole("button", { name: "Добавить агента" }).click()
  const sheet = page.getByRole("dialog", { name: "Новый агент" })
  await sheet.getByLabel("Slug").fill("ts-dev")
  await sheet.getByLabel("Название").fill("TS dev")
  await sheet.getByLabel("Роль").fill("Implementer")
  await sheet.getByLabel("Описание").fill("TypeScript service developer")
  await sheet.getByLabel("Цель").fill("Write TypeScript services")
  await sheet.getByRole("checkbox", { name: "Сборка" }).check()
  await sheet.getByRole("checkbox", { name: "TypeScript" }).check()
  await sheet.getByRole("checkbox", { name: "Spring Boot" }).check()
  await sheet.getByRole("button", { name: "Сохранить" }).click()

  await expect(page.getByText("TS dev")).toBeVisible()
  expect(calls.find((call) => call.method === "POST")?.body).toEqual({
    slug: "ts-dev",
    title: "TS dev",
    role: "Implementer",
    description: "TypeScript service developer",
    goal: "Write TypeScript services",
    stages: ["build"],
    stacks: ["typescript"],
    skillSlugs: ["spring-boot"],
    enabled: true,
  })

  const row = page.locator(".p-intent-row-item").filter({ hasText: "TS dev" })
  await row.getByRole("button", { name: "Показать детали" }).click()
  await row.getByRole("button", { name: "Изменить" }).click()
  const editSheet = page.getByRole("dialog", { name: "Агент TS dev" })
  await editSheet.getByLabel("Название").fill("TS developer")
  await editSheet.getByRole("button", { name: "Сохранить" }).click()

  await expect(page.getByText("TS developer")).toBeVisible()
  const patch = calls.find((call) => call.method === "PATCH")
  expect(patch?.path).toBe(`/api/admin/agents/${created.id}`)
  expect(patch?.body).toMatchObject({ title: "TS developer" })

  const editedRow = page.locator(".p-intent-row-item").filter({ hasText: "TS developer" })
  await editedRow.getByRole("button", { name: "Удалить" }).click()
  const dialog = page.getByRole("dialog", { name: "Удалить агента?" })
  await dialog.getByRole("button", { name: "Удалить" }).click()

  await expect(page.getByText("TS developer")).toHaveCount(0)
  expect(calls.filter((call) => call.method === "DELETE").map((call) => call.path)).toEqual([
    `/api/admin/agents/${created.id}`,
  ])
})
