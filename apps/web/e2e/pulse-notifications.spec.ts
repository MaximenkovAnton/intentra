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

test("shows the read-only Journal grouped by date", async ({ page }) => {
  await installPulseApi(page, { role: "owner", signedIn: true })
  await page.goto("/notifications?workspace=platform")

  await expect(page.getByRole("heading", { name: "Журнал", level: 1 })).toBeVisible()
  await expect(page.getByRole("heading", { name: "Сегодня" })).toBeVisible()
  await expect(page.getByText("Решённое").first()).toBeVisible()
  await expect(page.getByText("Прочитанное").first()).toBeVisible()

  const rows = page.locator(".p-notification-row")
  await expect(rows).toHaveCount(4)
  await expect(rows.locator("button")).toHaveCount(0)
  await expect(rows.nth(0)).toHaveAttribute(
    "href",
    /\/intents\/[0-9a-f-]+\?q=[0-9a-f-]+$/,
  )
  await expect(rows.nth(1)).toHaveAttribute(
    "href",
    /\/intents\/[0-9a-f-]+\?panel=acceptance$/,
  )
  await expect(rows.nth(2)).toHaveAttribute(
    "href",
    /\/intents\/[0-9a-f-]+\?panel=execution&task=task-1$/,
  )
  await expect(rows.nth(3)).toHaveAttribute(
    "href",
    /\/runners\?runner=[0-9a-f-]+$/,
  )

  const resolvedRequest = page.waitForRequest(
    (request) =>
      new URL(request.url()).pathname === "/api/notifications" &&
      new URL(request.url()).searchParams.get("status") === "resolved",
  )
  await page.getByRole("button", { name: "Решённые" }).click()
  await resolvedRequest
  await expect(rows).toHaveCount(1)
})

test("opens the exact question target from the bell", async ({ page }) => {
  await installPulseApi(page, { role: "owner", signedIn: true })
  await page.goto("/work")

  await page.getByRole("button", { name: /Уведомления/ }).click()
  await page.locator(".p-notification-row").first().click()

  await expect(page).toHaveURL(/^.*\/intents\/[0-9a-f-]+\?q=[0-9a-f-]+$/)
})
