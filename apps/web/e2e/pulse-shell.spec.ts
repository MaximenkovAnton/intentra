import { expect, test } from "@playwright/test"
import { installPulseApi } from "./support/pulse"

test("desktop shell keeps the brand in the sidebar", async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 900 })
  await installPulseApi(page, { role: "owner", signedIn: true })
  await page.goto("/overview")

  const sidebar = page.locator(".p-shell__sidebar")
  await expect(sidebar).toBeVisible()
  await expect(sidebar.getByRole("link", { name: "Intentra" })).toBeVisible()
  await expect(sidebar.getByRole("button", { name: "Новое намерение" })).toBeVisible()
  expect(Math.round((await sidebar.boundingBox())?.width ?? 0)).toBe(240)
  await expect(page.locator(".p-topbar__mark")).toBeHidden()
  await expect(page.locator(".p-shell__bottom")).toBeHidden()
  const fits = await page.evaluate(
    () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
  )
  expect(fits).toBe(true)
})

test("tablet shell uses the icon rail", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 900 })
  await installPulseApi(page, { role: "owner", signedIn: true })
  await page.goto("/overview")

  const rail = page.locator(".p-shell__rail")
  await expect(rail).toBeVisible()
  await expect(rail.getByRole("link", { name: "Intentra" })).toBeVisible()
  const action = rail.getByRole("button", { name: "Новое намерение" })
  await expect(action).toBeVisible()
  expect((await action.textContent())?.trim()).toBe("")
  await expect(page.locator(".p-shell__sidebar")).toBeHidden()
  await expect(page.locator(".p-shell__bottom")).toBeHidden()
  await expect(page.locator(".p-topbar__mark")).toBeHidden()
})

test("phone shell has the mark, full-width search and bottom nav", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await installPulseApi(page, { role: "owner", signedIn: true })
  await page.goto("/overview")

  const bottom = page.locator(".p-shell__bottom")
  await expect(page.locator(".p-topbar__mark")).toBeVisible()
  await expect(page.locator(".p-palette-trigger__label")).toBeVisible()
  await expect(page.locator(".p-palette-trigger__shortcut")).toBeHidden()
  expect((await page.locator(".p-palette-trigger").boundingBox())?.width ?? 0).toBeGreaterThan(195)
  for (const name of ["Обзор", "Интенты", "Runner’ы", "Память"]) {
    await expect(bottom.getByRole("link", { name })).toBeVisible()
  }
  await expect(bottom.getByRole("button", { name: "Ещё" })).toBeVisible()
  await expect(bottom.locator(".p-bottom-nav__link")).toHaveCount(5)
  const fits = await page.evaluate(
    () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
  )
  expect(fits).toBe(true)
})
