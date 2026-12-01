import { expect, test } from "@playwright/test"
import { installPulseApi } from "./support/pulse"

test("renders four event groups as a channel multi-select and patches one preference", async ({
  page,
}) => {
  const state = await installPulseApi(page, { role: "owner", signedIn: true })
  await page.goto("/settings/notifications")

  await expect(
    page.getByRole("heading", { name: "Настройки уведомлений", level: 1 }),
  ).toBeVisible()
  await expect(page.locator("fieldset.p-channels__event")).toHaveCount(4)
  await expect(page.getByRole("checkbox")).toHaveCount(16)

  const alwaysOn = page.getByRole("checkbox", { name: "В приложении" })
  await expect(alwaysOn).toHaveCount(4)
  for (const box of await alwaysOn.all()) {
    await expect(box).toBeDisabled()
    await expect(box).toBeChecked()
  }

  const escalation = page.locator("fieldset.p-channels__event", { hasText: "Требуется ответ" })
  const email = escalation.getByRole("checkbox", { name: "Email" })
  await email.click()

  await expect(email).toBeChecked()
  expect(state.channelPatches).toEqual([
    { preferences: [{ kind: "escalation", channel: "email", enabled: true }] },
  ])
})

test("saves quiet hours and points the time zone to general settings", async ({ page }) => {
  const state = await installPulseApi(page, { role: "owner", signedIn: true })
  await page.goto("/settings/notifications")

  const quietHours = page.getByRole("switch", { name: "Тихие часы" })
  await expect(quietHours).toBeChecked()
  await expect(page.getByLabel("Начало")).toHaveValue("22:00")
  await expect(page.getByLabel("Конец")).toHaveValue("08:00")
  await expect(
    page.getByText("Тихие часы считаются в часовом поясе Europe/Berlin."),
  ).toBeVisible()
  await expect(page.getByRole("link", { name: "Изменить в настройках" })).toHaveAttribute(
    "href",
    "/settings",
  )

  await quietHours.click()

  await expect(quietHours).not.toBeChecked()
  expect(state.channelPatches).toEqual([{ quietHours: { enabled: false } }])
})

test("opens the notification inbox from the settings page", async ({ page }) => {
  await installPulseApi(page, { role: "owner", signedIn: true })
  await page.goto("/settings/notifications")

  await page.getByRole("link", { name: "Открыть уведомления" }).click()

  await expect(page).toHaveURL(/\/notifications$/)
  await expect(page.getByRole("heading", { name: "Уведомления", level: 1 })).toBeVisible()
  await expect(page.getByText("Новых уведомлений нет…")).toBeVisible()
})
