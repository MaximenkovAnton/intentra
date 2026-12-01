import { expect, test } from "@playwright/test"
import { collectConsoleErrors, expectNoConsoleErrors, installPulseApi, intentId } from "./support/pulse"

const LEGACY_REDIRECTS = [
  {
    from: "/projects/alpha/intents",
    to: /\/intents\?project=alpha$/,
    heading: { name: "Интенты", level: 1 },
  },
  {
    from: "/projects/alpha/memory",
    to: /\/memory\?project=alpha$/,
    heading: { name: "Память", level: 1 },
  },
]

for (const route of LEGACY_REDIRECTS) {
  test(`keeps the old link ${route.from} alive through its redirect`, async ({ page }) => {
    const consoleErrors = collectConsoleErrors(page)
    await installPulseApi(page, { role: "owner", signedIn: true })

    await page.goto(route.from)
    await expect(page).toHaveURL(route.to)
    await expect(page.getByRole("heading", route.heading)).toBeVisible()

    expectNoConsoleErrors(consoleErrors)
  })
}

test("keeps the old link /today alive through its redirect", async ({ page }) => {
  const consoleErrors = collectConsoleErrors(page)
  await installPulseApi(page, { role: "owner", signedIn: true })

  await page.goto("/today?project=alpha")
  await expect(page).toHaveURL(/\/overview\?project=alpha$/)
  await expect(page.getByRole("heading", { name: "Обзор", level: 1 })).toBeVisible()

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
