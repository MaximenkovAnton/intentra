import { expect, test } from "@playwright/test"
import type { Page } from "@playwright/test"
import {
  acceptanceIntentId,
  collectConsoleErrors,
  expectNoConsoleErrors,
  failedIntentId,
  firstQuestionId,
  installPulseApi,
  offlineRunnerId,
  questionIntentId,
} from "./support/pulse"

const questionHref = `/intents/${questionIntentId}?q=${firstQuestionId}`
const acceptanceHref = `/intents/${acceptanceIntentId}?panel=acceptance`
const failedHref = `/intents/${failedIntentId}?panel=execution&task=task-1`
const runnerHref = `/runners?runner=${offlineRunnerId}`

const chooseScope = async (page: Page, projectKey: string): Promise<void> => {
  await page.getByRole("button", { name: /Ассистент определит/ }).click()
  await page
    .getByRole("menuitemradio", { name: projectKey })
    .or(page.getByRole("option", { name: projectKey }))
    .or(page.getByRole("dialog", { name: /Проекты интента/ }).getByRole("button", { name: projectKey }))
    .first()
    .click()
}

const choosePriority = async (page: Page, label: string): Promise<void> => {
  await page
    .locator("form.p-work-composer")
    .getByRole("button", { name: /^Приоритет:/ })
    .click()
  await page.getByRole("menuitemradio", { name: new RegExp(label) }).click()
}

test("opens Work after sign-in and creates an intent that opens", async ({ page }) => {
  const consoleErrors = collectConsoleErrors(page)
  const state = await installPulseApi(page, { role: "owner", signedIn: true })

  await page.goto("/")
  await expect(page).toHaveURL(/\/work(\?.*)?$/)
  expect(new URL(page.url()).pathname).toBe("/work")
  await expect(page.getByRole("heading", { name: "Работа", level: 1 })).toBeVisible()
  await expect(page.getByText("Пространство: Платформа · 1 проект")).toBeVisible()
  await expect(page.getByText("2 ответа ждут · 1 исполнитель свободен")).toBeVisible()
  await expect(
    page.getByText("Пространство «Платформа» · задачи распределятся по проектам"),
  ).toBeVisible()

  await expect(page.getByLabel("Что нужно сделать?")).toBeVisible()
  await expect(page.getByRole("button", { name: "Создать" })).toBeVisible()
  await page.getByLabel("Что нужно сделать?").fill("Add a queue strip to Work. Then more.")
  await chooseScope(page, "alpha")
  await choosePriority(page, "Высокий")
  await page.getByRole("button", { name: "Создать" }).click()

  await expect.poll(() => state.createBody).toEqual({
    title: "Add a queue strip to Work",
    statement: "Add a queue strip to Work. Then more.",
    priority: "high",
    projectKeys: ["alpha"],
  })
  await expect(page).toHaveURL(/\/intents\/[0-9a-f-]{36}$/)
  expect(new URL(page.url()).pathname).toMatch(/^\/intents\/[0-9a-f-]{36}$/)

  expectNoConsoleErrors(consoleErrors)
})

test("opens the exact question, panel, task and runner targets", async ({ page }) => {
  const consoleErrors = collectConsoleErrors(page)
  await installPulseApi(page, { role: "owner", signedIn: true })

  await page.goto("/work")
  await expect(page.getByRole("heading", { name: "Работа", level: 1 })).toBeVisible()

  for (const href of [questionHref, acceptanceHref, failedHref, runnerHref]) {
    await expect(page.locator(`.p-work__attention a[href="${href}"]`)).toBeVisible()
  }

  await page.locator(`.p-work__attention a[href="${questionHref}"]`).click()
  await expect(page).toHaveURL(/\/intents\/[0-9a-f-]+\?q=[0-9a-f-]+$/)

  expectNoConsoleErrors(consoleErrors)
})
