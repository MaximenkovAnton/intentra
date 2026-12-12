import { expect, test } from "@playwright/test"
import {
  collectConsoleErrors,
  escalation,
  expectNoConsoleErrors,
  installPulseApi,
  intentId,
} from "./support/pulse"

test("shows the author of each message and the intent participants on the front office page", async ({
  page,
}) => {
  const consoleErrors = collectConsoleErrors(page)
  await installPulseApi(page, { role: "owner", signedIn: true })
  await page.goto(`/intents/${intentId}/office`)

  await expect(page.getByRole("heading", { name: "Front Office", level: 1 })).toBeVisible()
  const participants = page.locator('section[aria-labelledby="intent-participants-title"]')
  await expect(participants.getByText("Ada Lovelace")).toBeVisible()
  await expect(participants.getByText("Владелец")).toBeVisible()
  await expect(participants.getByText("Вы", { exact: true })).toBeVisible()
  await expect(participants.getByText("Grace Hopper")).toBeVisible()

  const messages = page.getByRole("list", { name: "История переписки" })
  await expect(messages.getByText("Grace Hopper")).toBeVisible()
  await expect(messages.getByText("Какая база нужна?")).toBeVisible()
  await expect(messages.getByText("Intentra")).toBeVisible()
  expectNoConsoleErrors(consoleErrors)
})

test("starts and drops the intent from the front office", async ({ page }) => {
  const consoleErrors = collectConsoleErrors(page)
  const state = await installPulseApi(page, {
    role: "owner",
    signedIn: true,
    intentStatus: "clarifying",
    officeFlow: true,
  })
  await page.goto(`/intents/${intentId}/office`)
  await expect(page.getByRole("heading", { name: "Front Office", level: 1 })).toBeVisible()

  await page.getByRole("button", { name: "Начать" }).click()
  await expect.poll(() => state.startCalls).toBe(1)
  await expect(page.getByRole("button", { name: "Начать" })).toHaveCount(0)

  await page.getByRole("button", { name: "Отбросить" }).click()
  const dialog = page.getByRole("dialog")
  await dialog.getByRole("textbox", { name: "Причина" }).fill("Не нужно")
  await dialog.getByRole("button", { name: "Отбросить" }).click()
  await expect.poll(() => state.dropBody).toEqual({ reason: "Не нужно" })
  await expect(page.getByText("Отброшен")).toBeVisible()
  await expect(page.getByRole("button", { name: "Начать" })).toHaveCount(0)

  expectNoConsoleErrors(consoleErrors)
})

test("answers an escalation with a custom variant and sends the typed text", async ({ page }) => {
  const state = await installPulseApi(page, { role: "owner", signedIn: true })
  await page.goto(`/intents/${intentId}/office`)

  const card = page.locator(`article[aria-label="${escalation.question}"]`)
  await card.getByRole("radio", { name: /Свой вариант/ }).click()
  await card.getByRole("textbox", { name: "Свой вариант" }).fill("SQLite с WAL")
  await card.getByRole("button", { name: "Ответить" }).click()

  await expect
    .poll(() => state.answerBody)
    .toEqual({
      batchId: escalation.id,
      answers: [{ escalationId: escalation.id, customAnswer: "SQLite с WAL" }],
    })
  await expect(card).toHaveCount(1)
  await expect(card.getByText("Ответ отправлен")).toBeVisible()
  await expect(card.getByRole("radio")).toHaveCount(0)
})
