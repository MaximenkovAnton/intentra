import { expect, test } from "@playwright/test"
import type { Page } from "@playwright/test"
import {
  collectConsoleErrors,
  expectNoConsoleErrors,
  installPulseApi,
  intent,
  intentId,
} from "./support/pulse"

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

test("keeps the one intent screen inside a 390 px viewport", async ({ page }) => {
  const consoleErrors = collectConsoleErrors(page)
  await installPulseApi(page, { role: "owner", signedIn: true })
  await page.setViewportSize({ width: 390, height: 844 })

  await page.goto(`/intents/${intentId}`)
  await expect(page.getByRole("heading", { name: intent.title, level: 1 })).toBeVisible()
  await expect(page.getByRole("heading", { name: "Вопросы" })).toBeVisible()
  await expect(page.getByRole("heading", { name: "Сейчас" })).toBeVisible()
  await expect(page.getByRole("progressbar", { name: "Прогресс по стадиям" })).toBeVisible()
  await expectNoHorizontalOverflow(page)
  await expect(page.locator(".p-shell__bottom")).toBeHidden()
  await expect(page.locator(".p-intent-sticky")).toBeVisible()
  await expect(page.getByRole("button", { name: "Назад" })).toBeVisible()

  expectNoConsoleErrors(consoleErrors)
})

test("opens a panel on load and Back closes it", async ({ page }) => {
  const consoleErrors = collectConsoleErrors(page)
  await installPulseApi(page, { role: "owner", signedIn: true })

  await page.goto(`/intents/${intentId}?panel=plan`)
  await expect(page.getByRole("heading", { name: "План" })).toBeVisible()

  await page.goto(`/intents/${intentId}`)
  await page.getByRole("button", { name: /Открыть: План/ }).click()
  await expect(page).toHaveURL(new RegExp(`/intents/${intentId}\\?panel=plan$`))
  await expect(
    page.getByRole("dialog").getByRole("heading", { name: "План" }),
  ).toBeVisible()

  await page.goBack()
  await expect(page).toHaveURL(new RegExp(`/intents/${intentId}$`))
  await expect(page.getByRole("dialog")).toHaveCount(0)

  expectNoConsoleErrors(consoleErrors)
})

test("answers one batch in one submit and leaves Work and the bell", async ({ page }) => {
  const consoleErrors = collectConsoleErrors(page)
  const state = await installPulseApi(page, { role: "owner", signedIn: true })

  await page.goto(`/intents/${intentId}`)
  await expect(page.getByRole("heading", { name: "Вопросы" })).toBeVisible()
  await page.getByRole("radio", { name: /PostgreSQL/ }).click()
  await page.getByRole("button", { name: "Ответить все" }).click()

  await expect(page.getByText("Ответы отправлены · этап продолжается")).toBeVisible()
  const answerBody = state.answerBody as { answers?: unknown[] } | null
  expect(answerBody?.answers).toHaveLength(1)

  await page.goto("/work")
  await expect(page.getByText("Ответить на вопрос")).toHaveCount(0)

  await expect(page.locator(".p-topbar__bell-badge")).toHaveCount(0)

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

  await page.getByRole("button", { name: "Продолжить" }).click()
  await expect(page.getByText("На паузе")).toHaveCount(0)
  await expect(page.getByRole("button", { name: "Пауза" })).toBeVisible()

  expectNoConsoleErrors(consoleErrors)
})
