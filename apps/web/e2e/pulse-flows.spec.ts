import { expect, test } from "@playwright/test"
import {
  collectConsoleErrors,
  escalation,
  expectNoConsoleErrors,
  installPulseApi,
  intent,
  intentId,
} from "./support/pulse"

test("Anton answers the escalation on a phone and accepts the same intent on a desktop", async ({
  page,
}) => {
  const consoleErrors = collectConsoleErrors(page)
  const state = await installPulseApi(page, { role: "owner", signedIn: true })
  await page.setViewportSize({ width: 390, height: 844 })

  await page.goto(`/intents/${intentId}`)
  await expect(page.getByRole("heading", { name: intent.title })).toBeVisible()
  await expect(page.getByText(escalation.question)).toBeVisible()
  await page.getByRole("radio", { name: /SQLite/ }).click()
  await page.getByRole("button", { name: "Ответить все" }).click()
  await expect
    .poll(() => state.answerBody)
    .toEqual({
      batchId: escalation.id,
      answers: [{ escalationId: escalation.id, optionId: "sqlite" }],
    })
  await expect(page.getByText("Ответы отправлены · этап продолжается")).toBeVisible()

  await page.setViewportSize({ width: 1200, height: 900 })
  await page.getByRole("link", { name: "Открыть приёмку" }).click()
  await expect(page).toHaveURL(new RegExp(`/intents/${intentId}\\?panel=acceptance$`))
  const panel = page.getByRole("dialog")
  await expect(panel.locator(".p-acceptance__count")).toHaveText("1 из 1")
  await panel.getByRole("button", { name: "Принять", exact: true }).click()
  const confirm = page.getByRole("dialog", { name: "Принять результат?" })
  await confirm.getByRole("button", { name: "Принять результат" }).click()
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
    page.getByRole("heading", { name: "Скажите, что нужно. Получите проверенный код." }),
  ).toBeVisible()

  await page.goto(`/intents/${intentId}/spec`)
  await expect(page).toHaveURL(/\/login\?returnTo=/)
  await expect(page.getByRole("heading", { name: "Вход в Intentra" })).toBeVisible()
  expect(decodeURIComponent(page.url())).toContain(`/intents/${intentId}/spec`)

  await page.getByRole("link", { name: "Войти через Pocket ID" }).click()
  await expect(page.getByRole("heading", { name: "Работа" })).toBeVisible()
  expect(state.signedIn).toBe(true)

  await page.goto(`/intents/${intentId}/spec`)
  await expect(page).toHaveURL(new RegExp(`/intents/${intentId}\\?panel=spec$`))
  await expect(page.getByRole("dialog", { name: "Спецификация" })).toBeVisible()

  await page.goto(`/intents/${intentId}/evidence`)
  await expect(page).toHaveURL(new RegExp(`/intents/${intentId}\\?panel=acceptance$`))
  const panel = page.getByRole("dialog")
  await expect(panel.getByText("AC-1")).toBeVisible()
  await expect(panel.getByText("src/intents.test.ts")).toBeVisible()

  await panel.getByRole("button", { name: "Принять", exact: true }).click()
  const confirm = page.getByRole("dialog", { name: "Принять результат?" })
  await confirm.getByRole("button", { name: "Принять результат" }).click()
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
  await expect(page.getByRole("heading", { level: 1, name: "Раннеры" })).toBeVisible()
  await expect(page.getByText("macbook-antona")).toBeVisible()
  await page.getByRole("button", { name: "Детали" }).click()
  const runnerSheet = page.getByRole("dialog", { name: "Runner: macbook-antona" })
  await expect(runnerSheet).toBeVisible()
  await expect(runnerSheet.getByText("Хранить интенты")).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(runnerSheet).toBeHidden()

  await page.goto(`/intents/${intentId}/evidence`)
  await expect(page).toHaveURL(new RegExp(`/intents/${intentId}\\?panel=acceptance$`))
  const panel = page.getByRole("dialog")
  await expect(panel.getByRole("heading", { name: "Проверки", exact: true })).toBeVisible()
  await expect(panel.getByText("tests")).toBeVisible()
  await expect(panel.getByText("Провален").first()).toBeVisible()

  await panel.getByRole("button", { name: "Отправить на доработку" }).click()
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
      const containers = [...document.querySelectorAll(".runner-project-group, .p-screen__cards")]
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
  await expect(page.getByRole("heading", { level: 1, name: "Раннеры" })).toBeVisible()
  const alphaGroup = page.locator(".runner-project-group", { hasText: "Alpha" })
  await expect(alphaGroup).toBeVisible()
  await expect(alphaGroup.getByText("macbook-antona")).toBeVisible()
  await expect(page.getByText("Отозванные", { exact: true })).toBeVisible()
  await expect(page.getByRole("button", { name: "Ещё" })).toBeVisible()
  await assertNoOverflow()

  await page.goto("/projects/alpha/runners")
  await expect(page.getByText("macbook-antona")).toBeVisible()
  await assertNoOverflow()

  expectNoConsoleErrors(consoleErrors)
})
