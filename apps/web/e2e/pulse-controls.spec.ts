import { expect, test } from "@playwright/test"
import type { Locator, Page } from "@playwright/test"
import { auditLayout } from "./support/layout"
import {
  collectConsoleErrors,
  expectNoConsoleErrors,
  installPulseApi,
  intentId,
} from "./support/pulse"

const MIN_TARGET = 44

const expectMinTarget = async (target: Locator, label: string): Promise<void> => {
  await expect(target, label).toBeVisible()
  const box = await target.boundingBox()
  expect(box?.width ?? 0, `${label} width`).toBeGreaterThanOrEqual(MIN_TARGET)
  expect(box?.height ?? 0, `${label} height`).toBeGreaterThanOrEqual(MIN_TARGET)
}

const expectMinContainerTargets = async (
  page: Page,
  selector: string,
  label: string,
): Promise<void> => {
  const boxes = await page.locator(selector).evaluateAll((nodes) =>
    nodes.map((node) => {
      const rect = node.getBoundingClientRect()
      return { width: rect.width, height: rect.height }
    }),
  )
  expect(boxes.length, `${label} count`).toBeGreaterThan(0)
  for (const [index, box] of boxes.entries()) {
    expect(box.width, `${label} ${String(index)} width`).toBeGreaterThanOrEqual(MIN_TARGET)
    expect(box.height, `${label} ${String(index)} height`).toBeGreaterThanOrEqual(MIN_TARGET)
  }
}

const PHONE_VIEWPORTS = [
  { width: 390, height: 844 },
  { width: 320, height: 568 },
] as const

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

  await page.goto(`/intents/${intentId}`)
  await expect(page.getByRole("radiogroup", { name: "Какую базу использовать?" })).toBeVisible()
  await expect(native).toHaveCount(0)

  await page.goto("/settings/notifications")
  await expect(page.getByRole("checkbox")).toHaveCount(16)
  await expect(page.getByRole("switch")).toHaveCount(1)
  await expect(native).toHaveCount(0)

  expectNoConsoleErrors(consoleErrors)
})

test("opens the priority chip as a radio menu and applies the urgent priority", async ({ page }) => {
  const consoleErrors = collectConsoleErrors(page)
  await installPulseApi(page, { role: "owner", signedIn: true })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(`/intents/${intentId}`)

  const chip = page.getByRole("button", { name: /^Приоритет:/ })
  await expect(chip).toBeVisible()
  await expect(chip).toHaveAccessibleName(/^Приоритет: Обычный/)
  await chip.click()

  await expect(page.getByRole("menuitemradio")).toHaveCount(4)
  await expect(page.getByRole("menuitemradio", { name: /Срочный/ })).toBeVisible()
  await page.getByRole("menuitemradio", { name: /Срочный/ }).click()

  await expect(chip).toHaveAccessibleName(/^Приоритет: Срочный/)
  await expectMinTarget(chip, "priority chip")

  expectNoConsoleErrors(consoleErrors)
})

test("honours the slash and question-mark shortcuts and the shortcuts setting", async ({
  page,
}) => {
  const consoleErrors = collectConsoleErrors(page)
  await installPulseApi(page, { role: "owner", signedIn: true })
  await page.goto("/work")
  await expect(page.getByRole("heading", { name: "Работа", level: 1 })).toBeVisible()

  const trigger = page.getByRole("button", { name: /^Поиск или команда/ })
  await trigger.click()
  await expect(page.getByRole("combobox")).toBeVisible()
  await page.keyboard.press("/")
  await page.keyboard.press("?")
  await expect(page.getByRole("dialog", { name: "Сочетания клавиш" })).toHaveCount(0)
  await expect(page.getByRole("dialog")).toHaveCount(1)
  await page.keyboard.press("Escape")
  await expect(page.getByRole("dialog")).toHaveCount(0)

  const composer = page.getByLabel("Что нужно сделать?")
  await composer.click()
  await page.keyboard.press("/")
  await page.keyboard.press("?")
  await expect(page.getByRole("dialog")).toHaveCount(0)
  await expect(composer).toHaveValue("/?")

  await trigger.focus()
  await page.keyboard.press("?")
  const help = page.getByRole("dialog", { name: "Сочетания клавиш" })
  await expect(help).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(help).toHaveCount(0)
  await expect(trigger).toBeFocused()

  await page.goto("/settings")
  await expect(page.getByRole("heading", { name: "Настройки", level: 1 })).toBeVisible()
  const shortcuts = page.getByRole("switch", { name: "Сочетания клавиш" })
  await expect(shortcuts).toHaveAttribute("aria-checked", "true")
  await shortcuts.click()
  await expect(shortcuts).toHaveAttribute("aria-checked", "false")
  expect(await page.evaluate(() => window.localStorage.getItem("intentra.shortcuts"))).toBe("off")

  await page.keyboard.press("/")
  await page.keyboard.press("?")
  await expect(page.getByRole("dialog")).toHaveCount(0)

  await page.reload()
  await expect(page.getByRole("heading", { name: "Настройки", level: 1 })).toBeVisible()
  const reloaded = page.getByRole("switch", { name: "Сочетания клавиш" })
  await expect(reloaded).toHaveAttribute("aria-checked", "false")
  await page.keyboard.press("/")
  await page.keyboard.press("?")
  await expect(page.getByRole("dialog")).toHaveCount(0)

  await reloaded.click()
  await expect(page.getByRole("switch", { name: "Сочетания клавиш" })).toHaveAttribute(
    "aria-checked",
    "true",
  )
  expect(await page.evaluate(() => window.localStorage.getItem("intentra.shortcuts"))).toBe("on")

  expectNoConsoleErrors(consoleErrors)
})

test("keeps the first, tenth and last Work rows clear of the sticky bars at 390 px", async ({
  page,
}) => {
  const consoleErrors = collectConsoleErrors(page)
  await installPulseApi(page, { role: "owner", signedIn: true, workMode: "long" })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto("/work")
  await expect(page.getByRole("heading", { name: "Работа", level: 1 })).toBeVisible()

  const rows = page.locator(".p-work-row__title")
  await expect(rows).toHaveCount(12)

  for (const index of [0, 9, 11]) {
    const row = rows.nth(index)
    await row.focus()
    await expect(row).toBeFocused()
    const result = await page.evaluate(() => {
      const focused = document.activeElement
      if (!(focused instanceof HTMLElement)) return { focused: false, coveredBy: [] as string[] }
      const rect = focused.getBoundingClientRect()
      const intersects = (bar: DOMRect): boolean =>
        rect.left < bar.right && bar.left < rect.right && rect.top < bar.bottom && bar.top < rect.bottom
      const coveredBy = [".p-topbar", ".p-shell__bottom", ".p-sticky-action"]
        .flatMap((selector) => Array.from(document.querySelectorAll<HTMLElement>(selector)))
        .filter((bar) => {
          const barRect = bar.getBoundingClientRect()
          const style = getComputedStyle(bar)
          return (
            barRect.width > 0 &&
            barRect.height > 0 &&
            style.display !== "none" &&
            style.visibility !== "hidden" &&
            intersects(barRect)
          )
        })
        .map((bar) => bar.className)
      return { focused: true, coveredBy }
    })
    expect(result.focused, `row ${String(index)} is focusable`).toBe(true)
    expect(result.coveredBy, `row ${String(index)} is not covered`).toEqual([])
  }

  expectNoConsoleErrors(consoleErrors)
})

for (const viewport of PHONE_VIEWPORTS) {
  test(`keeps the named phone targets at 44 px at ${String(viewport.width)}x${String(viewport.height)}`, async ({
    page,
  }) => {
    const consoleErrors = collectConsoleErrors(page)
    await installPulseApi(page, { role: "owner", signedIn: true })
    await page.setViewportSize(viewport)
    await page.goto("/work")
    await expect(page.getByRole("heading", { name: "Работа", level: 1 })).toBeVisible()
    await auditLayout(page, `Work home at ${String(viewport.width)}x${String(viewport.height)}`)

    await expectMinTarget(
      page.getByRole("group", { name: "Проекты" }).getByRole("button", { name: "Все", exact: true }),
      "project filter chip",
    )
    await expectMinTarget(
      page.locator("form.p-work-composer").getByRole("button", { name: /^Приоритет:/ }),
      "priority chip",
    )
    await page.locator("form.p-work-composer").getByRole("button", { name: /^Приоритет:/ }).click()
    await expectMinTarget(page.getByRole("menuitemradio").first(), "priority menu option")
    await page.keyboard.press("Escape")
    await expect(page.getByRole("menuitemradio")).toHaveCount(0)
    await expectMinTarget(page.locator(".p-work-row__priority").first(), "row priority control")
    await expectMinTarget(page.locator(".p-topbar__bell"), "bell icon button")
    await expectMinTarget(page.locator(".p-avatar-button"), "user menu icon button")

    await page.goto("/settings/notifications")
    await expect(
      page.getByRole("heading", { name: "Настройки уведомлений", level: 1 }),
    ).toBeVisible()
    await expect(page.getByRole("checkbox")).toHaveCount(16)
    await expect(page.getByRole("switch")).toHaveCount(1)
    await auditLayout(
      page,
      `Notification settings at ${String(viewport.width)}x${String(viewport.height)}`,
    )
    await expectMinContainerTargets(page, ".p-checkbox", "checkbox")
    await expectMinContainerTargets(page, ".p-switch", "switch")

    expectNoConsoleErrors(consoleErrors)
  })
}
