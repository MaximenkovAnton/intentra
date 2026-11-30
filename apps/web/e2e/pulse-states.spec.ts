import { expect, test } from "@playwright/test"
import { installPulseApi } from "./support/pulse"

test("shows an empty Overview with an explanation and the next action", async ({ page }) => {
  await installPulseApi(page, { role: "owner", signedIn: true, todayMode: "empty" })
  await page.goto("/overview")
  await expect(page.getByRole("heading", { name: "Обзор", level: 1 })).toBeVisible()
  await expect(page.getByText("Нет доступных проектов")).toBeVisible()
  await expect(
    page.getByText("Создайте первый проект, чтобы увидеть обзор работы."),
  ).toBeVisible()
  await expect(page.getByRole("link", { name: "Создать проект" })).toBeVisible()
})

test("shows the Overview failure with its consequence and recovers on retry", async ({ page }) => {
  const state = await installPulseApi(page, { role: "owner", signedIn: true, todayMode: "error" })
  await page.goto("/overview")

  await expect(page.getByText("Не получилось загрузить. Данные не потеряны — попробуйте ещё раз.")).toBeVisible()
  const retry = page.getByRole("button", { name: "Повторить" })
  await expect(retry).toBeVisible()

  state.todayMode = "data"
  await retry.click()
  await expect(page.getByRole("heading", { name: "Требует внимания" })).toBeVisible()
  await expect(page.getByText("Хранить интенты").first()).toBeVisible()
})

test("renders a busy skeleton while Overview is still loading", async ({ page }) => {
  await installPulseApi(page, { role: "owner", signedIn: true, todayDelayMs: 8000 })
  await page.goto("/overview", { waitUntil: "commit" })
  await expect(page.getByRole("heading", { name: "Обзор", level: 1 })).toBeVisible()
  await expect(page.locator('[aria-busy="true"]').first()).toBeVisible({ timeout: 10_000 })
  await expect(page.locator(".p-skeleton").first()).toBeVisible()
})

test("keeps the last Overview data and warns when the refresh fails", async ({ page }) => {
  const state = await installPulseApi(page, { role: "owner", signedIn: true })
  await page.goto("/overview")
  await expect(page.getByText("Хранить интенты").first()).toBeVisible()

  state.todayMode = "error"
  await page.getByRole("button", { name: "Обновить" }).click()
  await expect(page.getByText("Показаны последние загруженные данные")).toBeVisible()
  await expect(page.getByText("Хранить интенты").first()).toBeVisible()
})
