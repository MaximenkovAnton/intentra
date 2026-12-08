import { expect, test } from "@playwright/test"
import type { Page } from "@playwright/test"
import {
  collectConsoleErrors,
  expectNoConsoleErrors,
  installPulseApi,
  intent,
  intentId,
} from "./support/pulse"

type Surface = { path: string; heading: string; tab: boolean }

const SURFACES: readonly Surface[] = [
  { path: `/intents/${intentId}`, heading: intent.title, tab: true },
  { path: `/intents/${intentId}/context`, heading: intent.title, tab: true },
  { path: `/intents/${intentId}/execution`, heading: intent.title, tab: true },
  { path: `/intents/${intentId}/acceptance`, heading: intent.title, tab: true },
  { path: `/intents/${intentId}/office`, heading: "Front Office", tab: false },
  { path: `/intents/${intentId}/tasks/web-ui`, heading: "Web UI", tab: false },
]

const expectNoHorizontalOverflow = async (page: Page): Promise<void> => {
  const report = await page.evaluate(() => {
    const viewportWidth = document.documentElement.clientWidth
    const isClipped = (element: Element): boolean => {
      for (let parent = element.parentElement; parent !== null; parent = parent.parentElement) {
        if (window.getComputedStyle(parent).overflowX !== "visible") return true
      }
      return false
    }
    const offenders = Array.from(document.body.querySelectorAll("*")).flatMap((element) => {
      const rect = element.getBoundingClientRect()
      if (rect.width === 0 || rect.right <= viewportWidth) return []
      if (isClipped(element)) return []
      const name = typeof element.className === "string" ? element.className : element.tagName
      return [`${element.tagName.toLowerCase()}.${name} right=${Math.round(rect.right)}`]
    })
    return {
      viewportWidth,
      scrollWidth: document.documentElement.scrollWidth,
      offenders: offenders.slice(0, 5),
    }
  })
  expect(report.scrollWidth, report.offenders.join(" | ")).toBeLessThanOrEqual(report.viewportWidth)
  expect(report.offenders, "elements cross the viewport edge").toEqual([])
}

test("keeps the workspace surfaces inside a 390 px viewport", async ({ page }) => {
  const consoleErrors = collectConsoleErrors(page)
  await installPulseApi(page, { role: "owner", signedIn: true })
  await page.setViewportSize({ width: 390, height: 844 })

  for (const surface of SURFACES) {
    await page.goto(surface.path)
    await expect(page.getByRole("heading", { name: surface.heading, level: 1 })).toBeVisible()
    if (surface.tab) {
      await expect(page.getByRole("tabpanel")).toBeVisible()
    }
    if (surface.path === `/intents/${intentId}`) {
      await expect(page.getByRole("progressbar", { name: "Прогресс по стадиям" })).toBeVisible()
    }
    await expectNoHorizontalOverflow(page)
    await expect(page.locator(".p-shell__bottom")).toBeVisible()
  }

  expectNoConsoleErrors(consoleErrors)
})

test("opens the front office from the workspace and returns with Back", async ({ page }) => {
  const consoleErrors = collectConsoleErrors(page)
  await installPulseApi(page, { role: "owner", signedIn: true })

  await page.goto(`/intents/${intentId}`)
  await expect(page.getByRole("heading", { name: intent.title, level: 1 })).toBeVisible()
  await page.locator("#front-office-trigger").click()
  await expect(page).toHaveURL(new RegExp(`/intents/${intentId}/office$`))
  await expect(page.getByRole("heading", { name: "Front Office", level: 1 })).toBeVisible()

  await page.goBack()
  await expect(page).toHaveURL(new RegExp(`/intents/${intentId}$`))
  await expect(page.getByRole("heading", { name: intent.title, level: 1 })).toBeVisible()

  expectNoConsoleErrors(consoleErrors)
})

test("opens a task from the execution tree and returns with Back", async ({ page }) => {
  const consoleErrors = collectConsoleErrors(page)
  await installPulseApi(page, { role: "owner", signedIn: true })

  await page.goto(`/intents/${intentId}/execution`)
  const rootRow = page.locator('.p-intent-row[data-depth="0"]')
  const taskRow = page.locator('.p-intent-row[data-depth="1"]', { hasText: "Web UI" })
  await expect(rootRow).toBeVisible()
  await expect(taskRow).toBeVisible()

  await taskRow.getByRole("link", { name: /Web UI/ }).click()
  await expect(page).toHaveURL(new RegExp(`/intents/${intentId}/tasks/web-ui$`))
  await expect(page.getByRole("heading", { name: "Web UI", level: 1 })).toBeVisible()
  await expect(page.getByRole("link", { name: "К исполнению" })).toHaveAttribute(
    "href",
    `/intents/${intentId}/execution`,
  )

  await page.goBack()
  await expect(page).toHaveURL(new RegExp(`/intents/${intentId}/execution$`))
  await expect(page.locator('.p-intent-row[data-depth="1"]', { hasText: "Web UI" })).toBeVisible()
  await expect(page.locator('.p-intent-row[data-depth="0"]')).toBeVisible()

  expectNoConsoleErrors(consoleErrors)
})

test("pauses and continues a running intent from the header", async ({ page }) => {
  const consoleErrors = collectConsoleErrors(page)
  await installPulseApi(page, { role: "editor", signedIn: true })

  await page.goto(`/intents/${intentId}`)
  await expect(page.getByRole("heading", { name: intent.title, level: 1 })).toBeVisible()

  await page.getByRole("button", { name: "Пауза" }).click()
  await expect(page.getByText("На паузе")).toBeVisible()
  await expect(page.getByRole("button", { name: "Продолжить" })).toBeVisible()
  await expect(page.getByRole("button", { name: "Пауза" })).toHaveCount(0)
  await expect(page.getByRole("button", { name: "Отменить интент" })).toBeVisible()

  await page.getByRole("button", { name: "Продолжить" }).click()
  await expect(page.getByText("На паузе")).toHaveCount(0)
  await expect(page.getByRole("button", { name: "Пауза" })).toBeVisible()

  expectNoConsoleErrors(consoleErrors)
})
