import { expect, test } from "@playwright/test"
import { collectConsoleErrors, expectNoConsoleErrors, installPulseApi } from "./support/pulse"

test("opens the Work project filter and writes the choice to the URL", async ({ page }) => {
  const consoleErrors = collectConsoleErrors(page)
  await installPulseApi(page, { role: "owner", signedIn: true })
  await page.goto("/work")
  await expect(page.getByRole("heading", { name: "Работа", level: 1 })).toBeVisible()

  await page
    .getByRole("group", { name: "Проекты" })
    .getByRole("button", { name: "alpha", exact: true })
    .click()
  await expect(page).toHaveURL(/[?&]project=alpha(&|$)/)
  await expect(
    page.getByRole("group", { name: "Проекты" }).getByRole("button", { name: "alpha", exact: true }),
  ).toHaveAttribute("aria-pressed", "true")

  expectNoConsoleErrors(consoleErrors)
})

test("selects the active segment and keeps it in the URL", async ({ page }) => {
  const consoleErrors = collectConsoleErrors(page)
  await installPulseApi(page, { role: "owner", signedIn: true })
  await page.goto("/work")
  await expect(page.getByRole("heading", { name: "Работа", level: 1 })).toBeVisible()

  await page.getByRole("button", { name: /В работе/ }).first().click()
  await expect(page).toHaveURL(/[?&]segment=active(&|$)/)

  expectNoConsoleErrors(consoleErrors)
})

test("uses custom controls and no native select, checkbox, radio or date input", async ({ page }) => {
  const consoleErrors = collectConsoleErrors(page)
  await installPulseApi(page, { role: "owner", signedIn: true })
  const native = page.locator(
    "select, input[type=checkbox], input[type=date], input[type=radio]:not([aria-hidden='true'])",
  )

  await page.goto("/work")
  await expect(page.getByRole("heading", { name: "Работа", level: 1 })).toBeVisible()
  await expect(page.getByRole("group", { name: "Проекты" })).toBeVisible()
  await expect(native).toHaveCount(0)

  await page.goto(`/intents/00000000-0000-4000-8000-000000000003/office`)
  await expect(page.getByRole("radio", { name: /Свой вариант/ })).toBeVisible()
  await expect(native).toHaveCount(0)

  await page.goto("/settings/notifications")
  await expect(page.getByRole("checkbox")).toHaveCount(16)
  await expect(page.getByRole("switch")).toHaveCount(1)
  await expect(native).toHaveCount(0)

  expectNoConsoleErrors(consoleErrors)
})
