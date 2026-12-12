import { expect, test } from "@playwright/test"
import type { Page } from "@playwright/test"
import {
  collectConsoleErrors,
  escalation,
  expectNoConsoleErrors,
  installPulseApi,
  intent,
  intentId,
} from "./support/pulse"

const answerEscalation = async (page: Page, question: string): Promise<void> => {
  await page.getByRole("article", { name: question }).getByRole("button", { name: "Ответить" }).click()
  await page.getByRole("radio", { name: /SQLite/ }).check()
  await page.getByRole("dialog").getByRole("button", { name: "Ответить" }).click()
}

test("Anton answers the escalation on a phone and accepts the same intent on a desktop", async ({
  page,
}) => {
  const consoleErrors = collectConsoleErrors(page)
  const state = await installPulseApi(page, { role: "owner", signedIn: true })
  await page.setViewportSize({ width: 390, height: 844 })

  await page.goto(`/intents/${intentId}`)
  await expect(page.getByRole("heading", { name: intent.title })).toBeVisible()
  await expect(page.getByText(escalation.question)).toBeVisible()
  await answerEscalation(page, escalation.question)
  await expect
    .poll(() => state.answerBody)
    .toEqual({
      batchId: escalation.id,
      answers: [{ escalationId: escalation.id, optionId: "sqlite" }],
    })
  await expect(page.getByRole("dialog")).toBeHidden()

  await page.setViewportSize({ width: 1200, height: 900 })
  await page.getByRole("tab", { name: "Приёмка", exact: true }).click()
  await expect(page).toHaveURL(new RegExp(`/intents/${intentId}/acceptance$`))
  await expect(page.getByText("1 из 1")).toBeVisible()
  await page.getByRole("button", { name: "Принять", exact: true }).click()
  await expect.poll(() => state.acceptCalls).toBe(1)
  await expect(page.getByText("Принят", { exact: true })).toBeVisible()

  expectNoConsoleErrors(consoleErrors)
})

test("Marina lands on the public page, signs in, follows the legacy tabs and accepts the intent", async ({
  page,
}) => {
  const consoleErrors = collectConsoleErrors(page)
  const state = await installPulseApi(page, { role: "owner", signedIn: false })

  await page.goto("/")
  await expect(
    page.getByRole("heading", { name: "Расскажите Intentra, чего вы хотите достичь." }),
  ).toBeVisible()

  await page.goto(`/intents/${intentId}/spec`)
  await expect(page).toHaveURL(/\/login\?returnTo=/)
  await expect(page.getByRole("heading", { name: "Вход в Intentra" })).toBeVisible()
  expect(decodeURIComponent(page.url())).toContain(`/intents/${intentId}/spec`)

  await page.getByRole("link", { name: "Войти через Pocket ID" }).click()
  await expect(page.getByRole("heading", { name: "Работа" })).toBeVisible()
  expect(state.signedIn).toBe(true)

  await page.goto(`/intents/${intentId}/spec`)
  await expect(page).toHaveURL(new RegExp(`/intents/${intentId}/execution$`))
  await expect(page.locator('.p-intent-row[data-depth="1"]', { hasText: "Web UI" })).toBeVisible()

  await page.goto(`/intents/${intentId}/evidence`)
  await expect(page).toHaveURL(new RegExp(`/intents/${intentId}/acceptance$`))
  await expect(page.getByText("AC-1")).toBeVisible()
  await expect(page.getByText("src/intents.test.ts")).toBeVisible()

  await page.getByRole("button", { name: "Принять", exact: true }).click()
  await expect.poll(() => state.acceptCalls).toBe(1)
  await expect(page.getByText("Принят", { exact: true })).toBeVisible()

  expectNoConsoleErrors(consoleErrors)
})

test("Viktor finds the failed gate on the runner and sends the intent to rework", async ({
  page,
}) => {
  const consoleErrors = collectConsoleErrors(page)
  const state = await installPulseApi(page, {
    role: "owner",
    signedIn: true,
    intentStatus: "awaiting_acceptance",
    gateStatus: "fail",
  })

  await page.goto("/runners")
  await expect(page.getByRole("heading", { name: "Runner’ы" })).toBeVisible()
  await expect(page.getByText("macbook-antona")).toBeVisible()
  await page.getByRole("button", { name: "Детали" }).click()
  const runnerSheet = page.getByRole("dialog", { name: "Runner: macbook-antona" })
  await expect(runnerSheet).toBeVisible()
  await expect(runnerSheet.getByText("Хранить интенты")).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(runnerSheet).toBeHidden()

  await page.goto(`/intents/${intentId}/evidence`)
  await expect(page).toHaveURL(new RegExp(`/intents/${intentId}/acceptance$`))
  await expect(page.getByText("Проверки", { exact: true })).toBeVisible()
  await expect(page.getByText("tests")).toBeVisible()
  await expect(page.getByText("Провален").first()).toBeVisible()

  await page.goto(`/intents/${intentId}`)
  await page.getByRole("button", { name: "Отправить на доработку" }).click()
  await page.getByLabel("Причина доработки").fill("Гейт tests упал — исправить сборку")
  await page.getByRole("button", { name: /Что переделать/ }).click()
  await page.getByRole("option", { name: "Исполнение" }).click()
  await page.locator("form.p-intent-rework").getByRole("button", { name: "Отправить на доработку" }).click()
  await expect.poll(() => state.reworkBody).toEqual({
    reason: "Гейт tests упал — исправить сборку",
    target: "build",
  })
  await expect(page.locator("form.p-intent-rework")).toBeHidden()

  expectNoConsoleErrors(consoleErrors)
})

test("keeps the runner groups on one column without horizontal overflow on a phone", async ({
  page,
}) => {
  const consoleErrors = collectConsoleErrors(page)
  await installPulseApi(page, { role: "owner", signedIn: true })
  await page.setViewportSize({ width: 390, height: 844 })

  const assertNoOverflow = async (): Promise<void> => {
    const overflow = await page.evaluate(() => {
      const containers = [...document.querySelectorAll(".runner-owner-group, .p-screen__cards")]
      return {
        containers: containers.map(
          (element) => element.scrollWidth <= element.clientWidth,
        ),
        document:
          document.documentElement.scrollWidth === document.documentElement.clientWidth,
      }
    })
    expect(overflow.containers.every(Boolean)).toBe(true)
    expect(overflow.document).toBe(true)
  }

  await page.goto("/runners")
  await expect(page.getByRole("heading", { name: "Runner’ы" })).toBeVisible()
  await expect(page.getByText("Вы", { exact: true })).toBeVisible()
  await expect(page.getByText("Отозванные", { exact: true })).toBeVisible()
  await expect(page.getByRole("button", { name: "Ещё" })).toBeVisible()
  await assertNoOverflow()

  await page.goto("/projects/alpha/runners")
  await expect(page.getByText("macbook-antona")).toBeVisible()
  await assertNoOverflow()

  expectNoConsoleErrors(consoleErrors)
})
