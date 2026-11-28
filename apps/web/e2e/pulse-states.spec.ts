import { expect, test } from "@playwright/test"
import { installPulseApi } from "./support/pulse"

test("shows an empty Today with an explanation and the next action", async ({ page }) => {
  await installPulseApi(page, { role: "owner", signedIn: true, todayMode: "empty" })
  await page.goto("/today")
  await expect(page.getByRole("heading", { name: "Сегодня", level: 1 })).toBeVisible()
  await expect(page.getByText("Сегодня тихо")).toBeVisible()
  await expect(
    page.getByText("Нет доступных проектов. Начните с создания проекта."),
  ).toBeVisible()
  await expect(page.getByRole("link", { name: "Создать проект" })).toBeVisible()
})

test("shows the Today failure with its consequence and recovers on retry", async ({ page }) => {
  const state = await installPulseApi(page, { role: "owner", signedIn: true, todayMode: "error" })
  await page.goto("/today")

  await expect(page.getByText("Не получилось загрузить. Данные не потеряны — попробуйте ещё раз.")).toBeVisible()
  const retry = page.getByRole("button", { name: "Повторить" })
  await expect(retry).toBeVisible()

  state.todayMode = "data"
  await retry.click()
  await expect(page.getByRole("heading", { name: "Требует вас" })).toBeVisible()
  await expect(page.getByText("Хранить интенты").first()).toBeVisible()
})

test("renders a busy skeleton while Today is still loading", async ({ page }) => {
  await installPulseApi(page, { role: "owner", signedIn: true, todayDelayMs: 8000 })
  await page.goto("/today", { waitUntil: "commit" })
  await expect(page.getByRole("heading", { name: "Сегодня", level: 1 })).toBeVisible()
  await expect(page.locator('[aria-busy="true"]').first()).toBeVisible({ timeout: 10_000 })
  await expect(page.locator(".p-skeleton").first()).toBeVisible()
})

test("keeps the last Today data and warns when the refresh fails", async ({ page }) => {
  const state = await installPulseApi(page, { role: "owner", signedIn: true })
  await page.goto("/today")
  await expect(page.getByText("Хранить интенты").first()).toBeVisible()

  state.todayMode = "error"
  await page.getByRole("button", { name: "Обновить" }).click()
  await expect(page.getByText("Показаны последние загруженные данные")).toBeVisible()
  await expect(page.getByText("Хранить интенты").first()).toBeVisible()
})
