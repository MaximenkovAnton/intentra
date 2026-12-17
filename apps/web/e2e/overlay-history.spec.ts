import { expect, test } from "@playwright/test"
import type { Page } from "@playwright/test"
import { collectConsoleErrors, expectNoConsoleErrors, installPulseApi } from "./support/pulse"

const navigateInApp = async (
  page: Page,
  linkName: string,
  pathname: string,
  heading: string,
) => {
  await page.goto("/work")
  await expect(page.getByRole("heading", { name: "Работа", level: 1 })).toBeVisible()
  await page.getByRole("link", { name: linkName }).click()
  await expect(page).toHaveURL(new RegExp(`${pathname}(\\?.*)?$`))
  await expect(page.getByRole("heading", { name: heading, level: 1 })).toBeVisible()
}

const openRunnerSheet = async (page: Page) => {
  await navigateInApp(page, "Раннеры", "/runners", "Раннеры")
  await page.getByRole("button", { name: "Детали" }).click()
  const sheet = page.getByRole("dialog", { name: "Runner: macbook-antona" })
  await expect(sheet).toBeVisible()
  return sheet
}

test("closes a dialog on browser Back and keeps the URL", async ({ page }) => {
  const consoleErrors = collectConsoleErrors(page)
  await installPulseApi(page, { role: "owner", signedIn: true })
  await navigateInApp(page, "Проекты", "/projects", "Проекты")
  const projectsUrl = page.url()

  const trigger = page.getByRole("button", { name: /^Поиск или команда/ }).first()
  await trigger.focus()
  await page.keyboard.press("?")
  const help = page.getByRole("dialog", { name: "Сочетания клавиш" })
  await expect(help).toBeVisible()

  await page.goBack()

  await expect(page.getByRole("dialog")).toHaveCount(0)
  await expect(page).toHaveURL(projectsUrl)
  await expect(page.getByRole("heading", { name: "Проекты", level: 1 })).toBeVisible()

  await page.goBack()
  await expect(page).toHaveURL(/\/work(\?.*)?$/)
  await expect(page.getByRole("heading", { name: "Работа", level: 1 })).toBeVisible()

  expectNoConsoleErrors(consoleErrors)
})

test("closes a sheet on browser Back and keeps the URL", async ({ page }) => {
  const consoleErrors = collectConsoleErrors(page)
  await installPulseApi(page, { role: "owner", signedIn: true })
  const sheet = await openRunnerSheet(page)
  const runnersUrl = page.url()

  await page.goBack()

  await expect(sheet).toHaveCount(0)
  await expect(page).toHaveURL(runnersUrl)
  await expect(page.getByRole("heading", { name: "Раннеры", level: 1 })).toBeVisible()

  await page.goBack()
  await expect(page).toHaveURL(/\/work(\?.*)?$/)
  await expect(page.getByRole("heading", { name: "Работа", level: 1 })).toBeVisible()

  expectNoConsoleErrors(consoleErrors)
})

test("closes a confirm dialog before the sheet under it", async ({ page }) => {
  const consoleErrors = collectConsoleErrors(page)
  await installPulseApi(page, { role: "owner", signedIn: true })
  const sheet = await openRunnerSheet(page)
  const runnersUrl = page.url()

  await sheet.getByRole("button", { name: "Отозвать" }).click()
  const confirm = page.getByRole("dialog", { name: "Отозвать раннер?" })
  await expect(confirm).toBeVisible()

  await page.goBack()

  await expect(confirm).toHaveCount(0)
  await expect(sheet).toBeVisible()
  await expect(page).toHaveURL(runnersUrl)

  await page.goBack()

  await expect(sheet).toHaveCount(0)
  await expect(page).toHaveURL(runnersUrl)

  await page.goBack()
  await expect(page).toHaveURL(/\/work(\?.*)?$/)
  await expect(page.getByRole("heading", { name: "Работа", level: 1 })).toBeVisible()

  expectNoConsoleErrors(consoleErrors)
})

test("lets the command palette navigate and Back returns to the previous route", async ({
  page,
}) => {
  const consoleErrors = collectConsoleErrors(page)
  await installPulseApi(page, { role: "owner", signedIn: true })
  await page.goto("/work")
  await expect(page.getByRole("heading", { name: "Работа", level: 1 })).toBeVisible()

  await page.getByRole("button", { name: /^Поиск или команда/ }).first().click()
  const palette = page.getByRole("dialog", { name: "Поиск или команда" })
  await expect(palette).toBeVisible()
  const navigation = palette.getByRole("group", { name: "Перейти" })
  await navigation.getByRole("option", { name: "Проекты" }).click()

  await expect(page).toHaveURL(/\/projects(\?.*)?$/)
  await expect(page.getByRole("heading", { name: "Проекты", level: 1 })).toBeVisible()
  await expect(page.getByRole("dialog")).toHaveCount(0)

  await page.goBack()

  await expect(page).toHaveURL(/\/work(\?.*)?$/)
  await expect(page.getByRole("heading", { name: "Работа", level: 1 })).toBeVisible()
  await expect(page.getByRole("dialog")).toHaveCount(0)

  expectNoConsoleErrors(consoleErrors)
})
