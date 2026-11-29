import AxeBuilder from "@axe-core/playwright"
import { expect, test } from "@playwright/test"
import type { Page } from "@playwright/test"
import { installPulseApi } from "./support/pulse"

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

    await expect(page.getByRole("heading", { name: "Команда агентов", level: 1 })).toBeVisible()
    await expect(page.getByText("Java dev")).toBeVisible()

    const metrics = await documentWidth(page)
    expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth)

    if (width === 390) {
      await expect(page.locator(".p-table thead")).toHaveCSS("position", "absolute")
      await page.getByRole("button", { name: "Создать агента" }).click()
      await expect(page.getByRole("dialog", { name: "Новый агент" })).toBeVisible()
      const sheetMetrics = await documentWidth(page)
      expect(sheetMetrics.scrollWidth).toBeLessThanOrEqual(sheetMetrics.clientWidth)
      await page.keyboard.press("Escape")
    } else {
      expect(
        await page.locator(".p-table thead").evaluate((element) =>
          getComputedStyle(element).position,
        ),
      ).not.toBe("absolute")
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

      const heading = language === "ru" ? "Команда агентов" : "Agent team"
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
