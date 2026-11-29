import { expect, test } from "@playwright/test"
import { installPulseApi } from "./support/pulse"

test("admin without projects lands on the empty Today and can open the project list", async ({
  page,
}) => {
  await installPulseApi(page, { isAdmin: true, noProjects: true, todayMode: "empty" })

  await page.goto("/today")
  await expect(page.getByRole("heading", { name: "Сегодня", level: 1 })).toBeVisible()
  await expect(page.getByText("Сегодня тихо")).toBeVisible()
  await expect(
    page.getByText("Нет доступных проектов. Начните с создания проекта."),
  ).toBeVisible()
  await expect(page.getByRole("link", { name: "Создать проект" })).toBeVisible()

  await page.goto("/projects")
  await expect(page.getByRole("heading", { name: "Проекты", level: 1 })).toBeVisible()
  await expect(page.getByRole("button", { name: "Создать проект" })).toBeVisible()
  await expect(page.getByText("Не получилось загрузить. Повторите попытку.")).toHaveCount(0)
})
