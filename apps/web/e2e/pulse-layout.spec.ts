import { expect, test } from "@playwright/test"
import { auditLayout, LAYOUT_WIDTHS } from "./support/layout"
import { installPulseApi } from "./support/pulse"

test("audits the Work home at every required width", async ({ page }) => {
  await installPulseApi(page, { role: "owner", signedIn: true })

  for (const width of LAYOUT_WIDTHS) {
    await page.setViewportSize({ width, height: 900 })
    await page.goto("/work")
    await expect(page.getByRole("heading", { name: "Работа", level: 1 })).toBeVisible()

    await auditLayout(page, `Work home at ${String(width)} px`)
  }
})
