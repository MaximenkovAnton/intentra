import { expect, test } from "@playwright/test"
import { installPulseApi } from "./support/pulse"

test("desktop shell keeps the brand in the sidebar", async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 900 })
  await installPulseApi(page, { role: "owner", signedIn: true })
  await page.goto("/work")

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

test("tablet shell keeps the rail in the left grid area", async ({ page }) => {
  await installPulseApi(page, { role: "owner", signedIn: true })

  for (const width of [1024, 768]) {
    await page.setViewportSize({ width, height: 900 })
    await page.goto("/work")
    await expect(page.getByRole("heading", { name: "Работа", level: 1 })).toBeVisible()

    const rail = page.locator(".p-shell__rail")
    await expect(rail).toBeVisible()
    await expect(page.locator(".p-shell__sidebar")).toBeHidden()
    await expect(page.locator(".p-shell__bottom")).toBeHidden()

    const railBox = await rail.boundingBox()
    const mainBox = await page.locator(".p-shell__main").boundingBox()
    expect(Math.round(railBox?.x ?? -1)).toBe(0)
    expect(Math.round(railBox?.width ?? 0)).toBe(72)
    expect(Math.round(mainBox?.x ?? -1)).toBe(72)
  }
})

test("phone shell has the mark, full-width search and bottom nav", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await installPulseApi(page, { role: "owner", signedIn: true })
  await page.goto("/work")
  await expect(page.getByRole("heading", { name: "Работа", level: 1 })).toBeVisible()

  const bottom = page.locator(".p-shell__bottom")
  await expect(page.locator(".p-topbar__mark")).toBeVisible()
  await expect(page.locator(".p-palette-trigger")).toBeVisible()
  await expect(bottom).toBeVisible()

  await expect(bottom.getByRole("link")).toHaveText(["Работа", "Проекты", "Runner’ы", "Память"])
  await expect(bottom.getByRole("button", { name: "Ещё", exact: true })).toBeVisible()
  await expect(bottom.locator(".p-bottom-nav__link")).toHaveCount(5)
  await expect(bottom.getByRole("link", { name: "Работа", exact: true })).toHaveAttribute(
    "aria-current",
    "page",
  )

  const fits = await page.evaluate(
    () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
  )
  expect(fits).toBe(true)
})

test("shows exactly one workspace switcher per breakpoint", async ({ page }) => {
  await installPulseApi(page, { role: "owner", signedIn: true })

  const breakpoints = [
    { width: 1200, container: ".p-shell__sidebar" },
    { width: 1024, container: ".p-shell__rail" },
    { width: 768, container: ".p-shell__rail" },
    { width: 390, container: ".p-topbar" },
  ] as const

  for (const { width, container } of breakpoints) {
    await page.setViewportSize({ width, height: 900 })
    await page.goto("/work")
    await expect(page.getByRole("heading", { name: "Работа", level: 1 })).toBeVisible()

    await expect(page.locator(".p-workspace-switcher:visible")).toHaveCount(1)
    await expect(page.locator(".p-workspace-switcher__trigger:visible")).toHaveCount(1)

    const trigger = page.locator(`${container} .p-workspace-switcher__trigger`)
    await expect(trigger).toBeVisible()
    await expect(trigger).toHaveAccessibleName(/Платформа/)

    for (const other of [".p-shell__sidebar", ".p-shell__rail", ".p-topbar"]) {
      if (other === container) continue
      await expect(page.locator(`${other} .p-workspace-switcher`)).toBeHidden()
    }
  }
})
