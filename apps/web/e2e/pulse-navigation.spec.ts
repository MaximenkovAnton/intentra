import { expect, test } from "@playwright/test"
import { collectConsoleErrors, expectNoConsoleErrors, installPulseApi, intentId } from "./support/pulse"

const WORK_REDIRECTS = [
  "/overview?workspace=platform&project=alpha",
  "/today?workspace=platform&project=alpha",
  "/intents?workspace=platform&project=alpha",
]

for (const from of WORK_REDIRECTS) {
  test(`keeps the old link ${from} alive through the Work home`, async ({ page }) => {
    const consoleErrors = collectConsoleErrors(page)
    await installPulseApi(page, { role: "owner", signedIn: true })

    await page.goto(from)
    await expect(page).toHaveURL(/\/work(\?.*)?$/)
    const url = new URL(page.url())
    expect(url.pathname).toBe("/work")
    expect(url.searchParams.get("workspace")).toBe("platform")
    expect(url.searchParams.get("project")).toBe("alpha")
    await expect(page.getByRole("heading", { name: "Работа", level: 1 })).toBeVisible()

    expectNoConsoleErrors(consoleErrors)
  })
}

test("keeps the old project index link /projects/alpha/intents alive through the Work home", async ({
  page,
}) => {
  const consoleErrors = collectConsoleErrors(page)
  await installPulseApi(page, { role: "owner", signedIn: true })

  await page.goto("/projects/alpha/intents")
  await expect(page).toHaveURL(/\/work(\?.*)?$/)
  expect(new URL(page.url()).pathname).toBe("/work")
  expect(new URL(page.url()).searchParams.get("project")).toBe("alpha")
  await expect(page.getByRole("heading", { name: "Работа", level: 1 })).toBeVisible()

  expectNoConsoleErrors(consoleErrors)
})

test("keeps the old link /projects/alpha/memory alive through its redirect", async ({ page }) => {
  const consoleErrors = collectConsoleErrors(page)
  await installPulseApi(page, { role: "owner", signedIn: true })

  await page.goto("/projects/alpha/memory")
  await expect(page).toHaveURL(/\/memory\?project=alpha$/)
  await expect(page.getByRole("heading", { name: "Alpha", level: 1 })).toBeVisible()

  expectNoConsoleErrors(consoleErrors)
})

test("opens the deep-linked intent tabs and keeps the removed office parameter inert", async ({ page }) => {
  const consoleErrors = collectConsoleErrors(page)
  await installPulseApi(page, { role: "owner", signedIn: true })

  await page.goto(`/intents/${intentId}/spec`)
  await expect(page).toHaveURL(new RegExp(`/intents/${intentId}/execution$`))
  await expect(page.locator('.p-intent-row[data-depth="1"]', { hasText: "Web UI" })).toBeVisible()

  await page.goto(`/intents/${intentId}/memory`)
  await expect(page).toHaveURL(new RegExp(`/intents/${intentId}/context$`))

  await page.goto(`/intents/${intentId}/evidence`)
  await expect(page).toHaveURL(new RegExp(`/intents/${intentId}/acceptance$`))
  await expect(page.getByText("AC-1")).toBeVisible()

  await page.goto(`/intents/${intentId}?office=1`)
  await expect(page.getByRole("heading", { name: "Хранить интенты", level: 1 })).toBeVisible()
  await expect(page.getByRole("tab", { name: "Обзор" })).toHaveAttribute(
    "aria-selected",
    "true",
  )
  await expect(page.getByRole("dialog")).toHaveCount(0)
  expect(new URL(page.url()).pathname).toBe(`/intents/${intentId}`)

  expectNoConsoleErrors(consoleErrors)
})

test("shows the public not-found page for an unknown link", async ({ page }) => {
  await installPulseApi(page, { signedIn: false })
  await page.goto("/this-route-does-not-exist")
  await expect(page.getByRole("heading", { name: "Страница не найдена" })).toBeVisible()
  await expect(page.getByRole("link", { name: "К проектам" })).toBeVisible()
})
