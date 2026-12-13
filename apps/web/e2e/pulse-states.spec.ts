import { expect, test } from "@playwright/test"
import { installPulseApi } from "./support/pulse"

const WORK_STATUS = "2 ответа ждут · 1 исполнитель свободен"

test("shows a Work failure with its consequence and recovers on retry", async ({ page }) => {
  const state = await installPulseApi(page, { role: "owner", signedIn: true, workMode: "error" })
  await page.goto("/work")
  await expect(page.getByRole("heading", { name: "Работа", level: 1 })).toBeVisible()

  const retry = page.getByRole("button", { name: "Повторить" })
  await expect(retry).toBeVisible()

  state.workMode = "data"
  await retry.click()
  await expect(page.getByText(WORK_STATUS)).toBeVisible()
})

test("renders a busy skeleton while Work is still loading", async ({ page }) => {
  await installPulseApi(page, { role: "owner", signedIn: true, workDelayMs: 8000 })
  await page.goto("/work", { waitUntil: "commit" })
  await expect(page.getByRole("heading", { name: "Работа", level: 1 })).toBeVisible()
  await expect(page.locator('[aria-busy="true"]').first()).toBeVisible({ timeout: 10_000 })
  await expect(page.locator(".p-skeleton").first()).toBeVisible()
})

test("shows the empty Work state and keeps the composer ready", async ({ page }) => {
  await installPulseApi(page, { role: "owner", signedIn: true, workMode: "empty" })
  await page.goto("/work")
  await expect(page.getByRole("heading", { name: "Работа", level: 1 })).toBeVisible()
  await expect(page.getByText("Пока ни одного интента")).toBeVisible()
  await expect(page.getByText("Опишите, что нужно, одной фразой.")).toBeVisible()
  await expect(page.getByLabel("Что нужно сделать?")).toBeEnabled()
})

test("keeps the last Work data when a refresh fails", async ({ page }) => {
  const state = await installPulseApi(page, { role: "owner", signedIn: true })
  await page.goto("/work")
  await expect(page.getByText(WORK_STATUS)).toBeVisible()

  state.workMode = "error"
  await page.getByRole("button", { name: "Обновить", exact: true }).click()
  await expect.poll(() => state.workCalls).toBeGreaterThan(1)
  await expect(page.getByText(WORK_STATUS)).toBeVisible()
})
