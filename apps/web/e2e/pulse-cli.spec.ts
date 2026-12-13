import { readFileSync } from "node:fs"
import { expect, test } from "@playwright/test"
import { installPulseApi } from "./support/pulse"

type Catalogue = {
  groups: ReadonlyArray<{
    name: string
    commands: ReadonlyArray<{ path: string; summary: string }>
  }>
}

const catalogue = JSON.parse(
  readFileSync(new URL("../src/generated/cli-catalogue.json", import.meta.url), "utf8"),
) as Catalogue

const COMMANDS = catalogue.groups.flatMap((group) =>
  group.commands.map((command) => `intentra ${command.path}`),
)

test("renders the shipped command tree and no target verb", async ({ page, context }) => {
  const apiRequests: string[] = []
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname
    if (path.startsWith("/api/")) apiRequests.push(path)
  })
  await context.grantPermissions(["clipboard-read", "clipboard-write"])
  await installPulseApi(page, { signedIn: false })

  await page.goto("/cli")
  await expect(page.getByRole("heading", { name: "CLI", level: 1 })).toBeVisible()
  await expect(page.getByRole("heading", { name: "Дерево команд" })).toBeVisible()

  const webTarget = new URL("/work", page.url()).toString()
  const target = page.getByRole("link", { name: webTarget })
  await expect(target).toBeVisible()
  await expect(target).toHaveAttribute("href", webTarget)

  for (const group of catalogue.groups) {
    await expect(
      page.getByRole("heading", { name: group.name, level: 3 }),
      group.name,
    ).toBeVisible()
  }
  await expect(page.locator("li.p-list-row")).toHaveCount(COMMANDS.length)
  for (const command of COMMANDS) {
    await expect(page.getByText(command, { exact: true }), command).toBeVisible()
  }
  for (const absent of ["intentra open", "intentra retry", "intentra work --workspace"]) {
    await expect(page.getByText(absent, { exact: true }), absent).toHaveCount(0)
  }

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
  const first = COMMANDS[0]
  if (first === undefined) throw new Error("the catalogue is empty")
  const row = page.locator("li.p-list-row").filter({ hasText: first })
  await row.getByRole("button", { name: "Скопировать" }).click()
  await expect(row.getByRole("button", { name: "Скопировано" })).toBeVisible()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(first)

  expect(apiRequests.length, "the CLI page adds no API request").toBe(settled)
  expect(
    apiRequests.filter((path) => path !== "/api/auth/me"),
    "the CLI page makes no request of its own",
  ).toEqual([])
})
