import { expect, test } from "@playwright/test"
import { installPulseApi } from "./support/pulse"

const COMMANDS = [
  "intentra work --workspace platform",
  "intentra open INT-142",
  "intentra answer INT-142",
  "intentra retry INT-131",
  "intentra runners --workspace platform",
  "intentra memory --workspace platform",
  "intentra help",
  "intentra work --workspace platform --json",
  "intentra work --workspace platform --no-color",
] as const

test("renders the CLI transcript and makes no API request", async ({ page, context }) => {
  const apiRequests: string[] = []
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname
    if (path.startsWith("/api/")) apiRequests.push(path)
  })
  await context.grantPermissions(["clipboard-read", "clipboard-write"])
  await installPulseApi(page, { signedIn: false })

  await page.goto("/cli")
  await expect(page.getByRole("heading", { name: "CLI", level: 1 })).toBeVisible()
  await expect(page.getByText("Терминал · тот же продукт")).toBeVisible()
  await expect(page.getByText("Четыре задачи теми же словами.")).toBeVisible()

  const webTarget = new URL("/work", page.url()).toString()
  const target = page.getByRole("link", { name: webTarget })
  await expect(target).toBeVisible()
  await expect(target).toHaveAttribute("href", webTarget)

  for (const command of COMMANDS) {
    await expect(page.getByText(command, { exact: true }), command).toBeVisible()
  }
  await expect(page.getByRole("button", { name: "Скопировать" })).toHaveCount(COMMANDS.length)

  const exitCodes = page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: "Коды выхода" }) })
  await expect(exitCodes.getByRole("heading", { name: "Коды выхода" })).toBeVisible()
  for (const code of ["0", "1", "2", "3", "4", "5", "6", "7", "8"]) {
    await expect(exitCodes.getByText(code, { exact: true }), code).toBeVisible()
  }
  await expect(exitCodes.getByText("Успех")).toBeVisible()
  await expect(exitCodes.getByText("Конфликт состояния")).toBeVisible()

  await page.waitForLoadState("networkidle")
  const settled = apiRequests.length
  const answerBlock = page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: "Ответить" }) })
  await answerBlock.getByRole("button", { name: "Скопировать" }).click()
  await expect(answerBlock.getByRole("button", { name: "Скопировано" })).toBeVisible()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("intentra answer INT-142")

  expect(apiRequests.length, "the CLI page adds no API request").toBe(settled)
  expect(
    apiRequests.filter((path) => path !== "/api/auth/me"),
    "the CLI page makes no request of its own",
  ).toEqual([])
})
