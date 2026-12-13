import { expect, test } from "@playwright/test"
import {
  collectConsoleErrors,
  expectNoConsoleErrors,
  installPulseApi,
  intentId,
} from "./support/pulse"

test("starts and drops the intent from its screen", async ({ page }) => {
  const consoleErrors = collectConsoleErrors(page)
  const state = await installPulseApi(page, {
    role: "owner",
    signedIn: true,
    intentStatus: "clarifying",
    officeFlow: true,
  })
  await page.goto(`/intents/${intentId}`)
  await expect(page.getByRole("heading", { name: "Хранить интенты", level: 1 })).toBeVisible()

  await page.getByRole("button", { name: "Начать" }).first().click()
  await expect.poll(() => state.startCalls).toBe(1)
  await expect(page.getByRole("button", { name: "Начать" })).toHaveCount(0)

  await page.getByRole("button", { name: "Ещё" }).click()
  await page.getByRole("menuitem", { name: "Удалить" }).click()
  const dialog = page.getByRole("dialog")
  await expect(dialog.getByRole("heading", { name: "Отбросить намерение" })).toBeVisible()
  await dialog.getByRole("textbox", { name: "Причина" }).fill("Не нужно")
  await dialog.getByRole("button", { name: "Отбросить" }).click()
  await expect.poll(() => state.dropBody).toEqual({ reason: "Не нужно" })
  await expect(page.getByText("Отброшен")).toBeVisible()
  await expect(page.getByRole("button", { name: "Начать" })).toHaveCount(0)

  expectNoConsoleErrors(consoleErrors)
})
