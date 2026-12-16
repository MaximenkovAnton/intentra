import { expect, test } from "@playwright/test"
import { collectConsoleErrors, expectNoConsoleErrors, installPulseApi } from "./support/pulse"

test("leaves the workspace after naming the consequence", async ({ page }) => {
  const consoleErrors = collectConsoleErrors(page)
  await installPulseApi(page, { role: "editor", signedIn: true })
  let leaveCalls = 0
  await page.route("**/api/workspaces/platform/leave", (route) => {
    leaveCalls += 1
    return route.fulfill({ status: 204, body: "" })
  })

  await page.goto("/workspace")
  await expect(
    page.getByRole("heading", { level: 1, name: "Пространство «Платформа»" }),
  ).toBeVisible()
  await page.getByRole("button", { name: "Покинуть пространство" }).click()
  const confirm = page.getByRole("dialog", { name: "Покинуть пространство «Платформа»?" })
  await expect(confirm).toBeVisible()
  await expect(confirm.getByText(/Раннеры останутся в аккаунте/)).toBeVisible()
  await confirm.getByRole("button", { name: "Покинуть пространство" }).click()

  await expect.poll(() => leaveCalls).toBe(1)
  await expect(page).toHaveURL(/\/work$/)
  expectNoConsoleErrors(consoleErrors)
})

test("deletes the workspace only after the key is typed", async ({ page }) => {
  const consoleErrors = collectConsoleErrors(page)
  await installPulseApi(page, { role: "owner", signedIn: true })
  let deleteCalls = 0
  await page.route("**/api/workspaces/platform", (route) => {
    if (route.request().method() !== "DELETE") return route.fallback()
    deleteCalls += 1
    return route.fulfill({ status: 204, body: "" })
  })

  await page.goto("/workspace")
  await expect(
    page.getByRole("heading", { level: 1, name: "Пространство «Платформа»" }),
  ).toBeVisible()
  await page.getByRole("button", { name: "Удалить пространство" }).click()
  const dialog = page.getByRole("dialog", { name: "Удалить пространство «Платформа»?" })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByText(/без возможности восстановления/)).toBeVisible()
  const confirm = dialog.getByRole("button", { name: "Удалить пространство" })
  await expect(confirm).toBeDisabled()
  expect(deleteCalls).toBe(0)

  await dialog.getByLabel("Введите ключ пространства platform для подтверждения").fill("platform")
  await expect(confirm).toBeEnabled()
  await confirm.click()

  await expect.poll(() => deleteCalls).toBe(1)
  await expect(page).toHaveURL(/\/work$/)
  expectNoConsoleErrors(consoleErrors)
})
