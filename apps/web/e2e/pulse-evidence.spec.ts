import { expect, test } from "@playwright/test"
import { installPulseApi, intentId } from "./support/pulse"

const specSha256 = "a".repeat(64)

test("puts the time or the AC id first and the status last in the acceptance rows", async ({ page }) => {
  await installPulseApi(page, { role: "owner", signedIn: true })
  await page.goto(`/intents/${intentId}/acceptance`)

  const gates = page.locator('section[aria-labelledby="acceptance-gates-title"] .p-acceptance__row')
  await expect(gates).toHaveCount(1)
  const gateCells = gates.first().locator("[data-cell]")
  await expect(gateCells).toHaveCount(3)
  await expect(gateCells.nth(0)).toHaveText("00:42")
  await expect(gateCells.nth(1)).toHaveText("tests")
  await expect(gateCells.last()).toContainText("Пройден")

  const dod = page.locator('section[aria-labelledby="acceptance-dod-title"] .p-acceptance__row')
  await expect(dod).toHaveCount(1)
  const dodCells = dod.first().locator("[data-cell]")
  await expect(dodCells.nth(0)).toHaveText("AC-1")
  await expect(dodCells.nth(1)).toHaveText("Интент создаётся и хранится.")
  await expect(dodCells.last().locator(".p-badge")).toHaveCount(1)
})

test("copies the full sha256 behind the shortened acceptance chip", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"])
  await installPulseApi(page, { role: "owner", signedIn: true })
  await page.goto(`/intents/${intentId}/acceptance`)

  const spec = page.locator('section[aria-labelledby="acceptance-spec-title"]')
  await expect(spec.locator(".p-codechip__text")).toHaveText("aaaaaaaa…")
  await spec.getByRole("button", { name: "Скопировать" }).click()

  await expect(spec.getByRole("button", { name: "Скопировано" })).toBeVisible()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(specSha256)
})
