import { expect, test } from "@playwright/test"
import { installPulseApi } from "./support/pulse"

const INTENT_ID = "00000000-0000-4000-8000-000000000142"
const QUESTION_ID = "00000000-0000-4000-8000-000000000143"
const FAILED_INTENT_ID = "00000000-0000-4000-8000-000000000131"
const OPEN_TARGET = `/intents/${INTENT_ID}?q=${QUESTION_ID}`
const ANSWER_TARGET = `/intents/${INTENT_ID}`
const ANSWER_COMMAND = `intentra intent answer ${INTENT_ID} --escalation ${QUESTION_ID} --option project-folder`

test("renders the four-job CLI transcript and copies a command", async ({ page, context }) => {
  const apiRequests: string[] = []
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname
    if (path.startsWith("/api/")) apiRequests.push(path)
  })
  await context.grantPermissions(["clipboard-read", "clipboard-write"])
  await installPulseApi(page, { signedIn: true })

  await page.goto("/cli")
  await expect(page.getByRole("heading", { name: "CLI", level: 1 })).toBeVisible()
  await expect(page.getByText("Терминал · тот же продукт")).toBeVisible()

  const transcript = page.getByRole("region", { name: "Пример вывода CLI" })
  for (const command of [
    "intentra work --workspace platform",
    `intentra intent show ${INTENT_ID}`,
    ANSWER_COMMAND,
    `intentra intent retry ${FAILED_INTENT_ID}`,
  ]) {
    await expect(transcript.getByText(command, { exact: true })).toBeVisible()
  }

  const webTarget = new URL("/work", page.url()).toString()
  await expect(page.getByRole("link", { name: webTarget })).toHaveAttribute("href", webTarget)
  await expect(
    transcript.getByRole("link", { name: OPEN_TARGET, exact: true }),
  ).toHaveAttribute("href", new URL(OPEN_TARGET, page.url()).toString())
  await expect(
    transcript.getByRole("link", { name: ANSWER_TARGET, exact: true }),
  ).toHaveAttribute("href", new URL(ANSWER_TARGET, page.url()).toString())

  for (const title of [
    "Создать",
    "Увидеть",
    "Ответить",
    "Восстановить",
    "Помнить",
    "Ещё",
    "Для машин",
  ]) {
    await expect(page.getByRole("heading", { name: title })).toBeVisible()
  }
  for (const command of [
    'intentra intent create --title "Выгрузка в Markdown" --statement "Выгрузить интенты в Markdown"',
    'intentra memory search "экспорт"',
    "intentra runner list",
    "intentra help",
  ]) {
    await expect(page.getByText(command, { exact: true })).toBeVisible()
  }
  const pageText = await page.locator("body").innerText()
  expect(pageText).not.toMatch(
    /INT-142|INT-131|i-markdown|intentra open |intentra answer |intentra retry |intentra new |intentra runners |intentra memory --workspace/,
  )

  const exitCodes = page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: "Коды выхода" }) })
  await expect(exitCodes.getByText("Конфликт состояния")).toBeVisible()
  await expect(exitCodes.getByText("8", { exact: true })).toBeVisible()

  const command = 'intentra memory search "экспорт"'
  const chip = page.locator(".p-codechip").filter({ hasText: command })
  await chip.getByRole("button", { name: "Скопировать" }).click()
  await expect(chip.getByRole("button", { name: "Скопировано" })).toBeVisible()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(command)

  expect(apiRequests.filter((path) => path.startsWith("/api/memory"))).toEqual([])
  expect(apiRequests.filter((path) => path.startsWith("/api/projects/"))).toEqual([])
})
