import { expect, test } from "@playwright/test"
import { installPulseApi } from "./support/pulse"

test("admin opens the Work home and the project list without errors", async ({ page }) => {
  await installPulseApi(page, { isAdmin: true })

  await page.goto("/work")
  await expect(page.getByRole("heading", { name: "Работа", level: 1 })).toBeVisible()
  await expect(page.getByText("2 ответа ждут · 1 исполнитель свободен")).toBeVisible()

  await page.goto("/projects")
  await expect(page.getByRole("heading", { name: "Проекты", level: 1 })).toBeVisible()
  await expect(page.getByRole("button", { name: "Создать проект" })).toBeVisible()
  await expect(page.getByText("Не получилось загрузить. Повторите попытку.")).toHaveCount(0)
})
