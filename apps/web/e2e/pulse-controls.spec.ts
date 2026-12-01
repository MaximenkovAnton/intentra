import { expect, test } from "@playwright/test"
import { collectConsoleErrors, expectNoConsoleErrors, installPulseApi, intentId } from "./support/pulse"

test("opens the Intents project filter with the keyboard and writes the choice to the URL", async ({
  page,
}) => {
  const consoleErrors = collectConsoleErrors(page)
  await installPulseApi(page, { role: "owner", signedIn: true })
  await page.goto("/intents")

  await page.getByRole("button", { name: "Фильтры", exact: true }).click()
  const trigger = page.getByRole("button", { name: "Проект Все", exact: true })
  await trigger.focus()
  await page.keyboard.press("Enter")
  await expect(page.getByRole("listbox", { name: "Проект" })).toBeVisible()
  await page.keyboard.press("ArrowDown")
  await page.keyboard.press("Enter")

  await expect(page).toHaveURL(/[?&]project=alpha(&|$)/)
  await expect(page.getByRole("button", { name: "Проект Alpha", exact: true })).toBeVisible()
  await expect(page.getByRole("listbox", { name: "Проект" })).toHaveCount(0)
  expectNoConsoleErrors(consoleErrors)
})

test("toggles a state group as a custom checkbox and keeps it in the URL", async ({ page }) => {
  const consoleErrors = collectConsoleErrors(page)
  await installPulseApi(page, { role: "owner", signedIn: true })
  await page.goto("/intents")

  await page.getByRole("button", { name: "Фильтры", exact: true }).click()
  const active = page.getByRole("checkbox", { name: "В работе" })
  await expect(active).toHaveAttribute("aria-checked", "false")
  await active.click()

  await expect(active).toHaveAttribute("aria-checked", "true")
  await expect(page).toHaveURL(/[?&]status=active(&|$)/)
  expectNoConsoleErrors(consoleErrors)
})

test("uses custom controls and no native select, checkbox, radio or date input", async ({ page }) => {
  const consoleErrors = collectConsoleErrors(page)
  await installPulseApi(page, { role: "owner", signedIn: true })
  const native = page.locator(
    "select, input[type=checkbox], input[type=date], input[type=radio]:not([aria-hidden='true'])",
  )

  await page.goto("/intents")
  await page.getByRole("button", { name: "Фильтры", exact: true }).click()
  await expect(page.getByRole("checkbox", { name: "В работе" })).toBeVisible()
  await expect(page.getByRole("button", { name: "Проект Все", exact: true })).toBeVisible()
  await expect(native).toHaveCount(0)

  await page.goto(`/intents/${intentId}/office`)
  await expect(page.getByRole("radio", { name: /Свой вариант/ })).toBeVisible()
  await expect(native).toHaveCount(0)

  await page.goto("/settings/notifications")
  await expect(page.getByRole("checkbox")).toHaveCount(16)
  await expect(page.getByRole("switch")).toHaveCount(1)
  await expect(native).toHaveCount(0)

  expectNoConsoleErrors(consoleErrors)
})
