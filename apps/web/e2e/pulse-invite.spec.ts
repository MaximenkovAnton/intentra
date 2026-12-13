import { expect, test } from "@playwright/test"
import { installPulseApi } from "./support/pulse"

const TOKEN = "invite-token-2f4c"
const INVALID_MESSAGE = "Приглашение недействительно. Попросите новое у пространства."
const STORAGE_KEY = "intentra.invite.token"

test("keeps the fragment token out of the URL and asks for sign-in", async ({ page }) => {
  const state = await installPulseApi(page, { signedIn: false })
  await page.goto(`/invite#${TOKEN}`)

  await expect(page).toHaveURL(/\/login\?returnTo=(%2F|\/)invite$/)
  expect(await page.evaluate((key) => window.sessionStorage.getItem(key), STORAGE_KEY)).toBe(TOKEN)
  expect(page.url()).not.toContain(TOKEN)
  expect(state.invitationToken).toBeNull()
})

test("accepts the stored token after sign-in and lands on Work", async ({ page }) => {
  const state = await installPulseApi(page, { signedIn: false })
  await page.goto(`/invite#${TOKEN}`)
  await expect(page).toHaveURL(/\/login\?returnTo=(%2F|\/)invite$/)

  state.signedIn = true
  await page.goto("/invite")

  await expect(page).toHaveURL(/\/work$/)
  await expect(page.getByRole("heading", { name: "Работа", level: 1 })).toBeVisible()
  expect(state.invitationToken).toBe(TOKEN)
  expect(state.contextPatches).toEqual([{ workspaceKey: "platform" }])
  expect(await page.evaluate((key) => window.sessionStorage.getItem(key), STORAGE_KEY)).toBeNull()
})

test("renders the invalid invitation message and never shows the token", async ({ page }) => {
  await installPulseApi(page, { signedIn: true, inviteOutcome: "not-found" })
  await page.goto(`/invite#${TOKEN}`)

  await expect(page.getByRole("heading", { name: "Приглашение", level: 1 })).toBeVisible()
  await expect(page.getByText(INVALID_MESSAGE)).toBeVisible()
  expect(page.url()).not.toContain(TOKEN)
  await expect(page.locator("body")).not.toContainText(TOKEN)
})
