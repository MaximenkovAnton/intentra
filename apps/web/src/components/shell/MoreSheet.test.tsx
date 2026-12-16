import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { cleanup, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"
import { i18n } from "../../i18n"
import { startInstallCapture } from "../../pwa/install"
import { installApiMock, jsonResponse } from "../../test/apiMock"
import { meContext, today, user as fixtureUser } from "../../test/fixtures"
import { installShellApi, renderMiniRouter, SHELL_ROUTES } from "../../test/miniRouter"
import { createInstallEnvironment, installPromptEvent } from "../../test/pwaUpdate"
import { AppShell } from "./AppShell"

describe("MoreSheet", () => {
  it("opens the more sheet with the mobile destinations", async () => {
    await i18n.changeLanguage("ru")
    installShellApi()
    const user = userEvent.setup()
    await renderMiniRouter("/overview", () => <AppShell />, SHELL_ROUTES)

    const bottom = document.querySelector(".p-shell__bottom") as HTMLElement
    const slots = bottom.querySelectorAll(".p-bottom-nav__link")
    expect(slots).toHaveLength(5)
    expect(within(bottom).getAllByRole("link").map((link) => link.textContent)).toEqual([
      "Работа",
      "Проекты",
      "Раннеры",
      "Память",
    ])
    const moreButton = within(bottom).getByRole("button", { name: "Ещё" })
    expect(moreButton).toHaveTextContent("Ещё")

    const rail = document.querySelector(".p-shell__rail") as HTMLElement
    const railLinks = Array.from(rail.querySelectorAll<HTMLAnchorElement>(".p-rail-nav__link"))
    expect(railLinks).toHaveLength(5)
    for (const link of railLinks) {
      const label = link.getAttribute("aria-label")
      const describedBy = link.getAttribute("aria-describedby")
      expect(label).not.toBeNull()
      expect(describedBy).not.toBeNull()
      expect(document.getElementById(describedBy ?? "")?.textContent).toBe(label)
    }

    await user.click(moreButton)
    const sheet = await screen.findByRole("dialog", { name: "Ещё" })
    const scope = within(sheet)
    expect(scope.getByRole("link", { name: "Работа" })).toHaveAttribute("href", "/work")
    expect(scope.getByRole("link", { name: "Проекты" })).toHaveAttribute("href", "/projects")
    expect(scope.getByRole("link", { name: "Журнал" })).toHaveAttribute("href", "/notifications")
    expect(scope.getByRole("link", { name: "Настройки" })).toHaveAttribute("href", "/settings")
    expect(scope.getByRole("button", { name: "Поиск" })).toBeInTheDocument()
    expect(scope.getByText("Язык")).toBeInTheDocument()
    expect(scope.getByText("Тема")).toBeInTheDocument()
    for (const label of ["Русский", "English", "Светлая", "Тёмная", "Системная", "Выйти"]) {
      expect(scope.getByRole("button", { name: label })).toBeInTheDocument()
    }

    const shell = readFileSync(resolve(process.cwd(), "src/styles/shell.css"), "utf8")
    expect(shell).toContain("min-inline-size: var(--touch-target)")
    expect(shell).toContain("min-block-size: var(--touch-target)")
    const tokens = readFileSync(resolve(process.cwd(), "src/styles/tokens.css"), "utf8")
    expect(tokens).toContain("--touch-target: 44px")
  })

  it("shows the agent team link for an instance admin only", async () => {
    await i18n.changeLanguage("ru")
    installShellApi({ isAdmin: true })
    const user = userEvent.setup()
    await renderMiniRouter("/overview", () => <AppShell />, SHELL_ROUTES)
    await screen.findByRole("button", { name: /Меню пользователя/ })

    const bottom = document.querySelector(".p-shell__bottom") as HTMLElement
    expect(bottom.querySelectorAll(".p-bottom-nav__link")).toHaveLength(5)
    const rail = document.querySelector(".p-shell__rail") as HTMLElement
    expect(rail.querySelectorAll(".p-rail-nav__link")).toHaveLength(6)

    await user.click(within(bottom).getByRole("button", { name: "Ещё" }))
    const sheet = await screen.findByRole("dialog", { name: "Ещё" })
    expect(within(sheet).getByRole("link", { name: "Агенты" })).toHaveAttribute(
      "href",
      "/agents",
    )

    cleanup()
    installShellApi()
    const regular = userEvent.setup()
    await renderMiniRouter("/overview", () => <AppShell />, SHELL_ROUTES)
    await screen.findByRole("button", { name: /Меню пользователя/ })
    const regularBottom = document.querySelector(".p-shell__bottom") as HTMLElement
    expect(regularBottom.querySelectorAll(".p-bottom-nav__link")).toHaveLength(5)
    const regularRail = document.querySelector(".p-shell__rail") as HTMLElement
    expect(regularRail.querySelectorAll(".p-rail-nav__link")).toHaveLength(5)
    await regular.click(within(regularBottom).getByRole("button", { name: "Ещё" }))
    const regularSheet = await screen.findByRole("dialog", { name: "Ещё" })
    expect(within(regularSheet).queryByRole("link", { name: "Агенты" })).toBeNull()
  })

  it("lists the notification inbox in the phone sheet", async () => {
    await i18n.changeLanguage("ru")
    installShellApi()
    const user = userEvent.setup()
    await renderMiniRouter("/overview", () => <AppShell />, SHELL_ROUTES)

    const bottom = document.querySelector(".p-shell__bottom") as HTMLElement
    await user.click(within(bottom).getByRole("button", { name: "Ещё" }))

    const sheet = await screen.findByRole("dialog", { name: "Ещё" })
    const link = within(sheet).getByRole("link", { name: "Журнал" })
    expect(link).toHaveAttribute("href", "/notifications")

    await user.click(link)
    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "Ещё" })).toBeNull()
    })
  })

  it("shows the bell unseen count on the Journal link", async () => {
    await i18n.changeLanguage("ru")
    installApiMock({
      "GET /api/me/context": () => jsonResponse(meContext),
      "GET /api/auth/me": () => jsonResponse(fixtureUser),
      "GET /api/today": () => jsonResponse(today),
      "GET /api/notifications": () =>
        jsonResponse({ items: [], nextCursor: null, unreadCount: 0 }),
      "GET /api/notifications/unread-count": () => jsonResponse({ count: 0 }),
      "GET /api/workspaces/platform/notifications/active": () =>
        jsonResponse({ items: [], total: 2, generatedAt: "2026-12-12T09:30:00.000Z" }),
    })
    const user = userEvent.setup()
    await renderMiniRouter("/overview", () => <AppShell />, SHELL_ROUTES)

    const bottom = document.querySelector(".p-shell__bottom") as HTMLElement
    await user.click(within(bottom).getByRole("button", { name: "Ещё" }))
    const sheet = await screen.findByRole("dialog", { name: "Ещё" })
    expect(await within(sheet).findByRole("link", { name: "Журнал 2" })).toHaveAttribute(
      "href",
      "/notifications",
    )
  })

  it("offers installation from the more sheet without an automatic banner", async () => {
    await i18n.changeLanguage("ru")
    installShellApi()
    const { environment, emit } = createInstallEnvironment()
    startInstallCapture(environment)
    emit(
      "beforeinstallprompt",
      installPromptEvent("accepted", {
        prompt: vi.fn(async () => undefined),
        preventDefault: vi.fn(),
      }),
    )
    const user = userEvent.setup()
    await renderMiniRouter("/overview", () => <AppShell />, SHELL_ROUTES)

    expect(screen.queryByRole("button", { name: "Установить приложение" })).toBeNull()

    const bottom = document.querySelector(".p-shell__bottom") as HTMLElement
    await user.click(within(bottom).getByRole("button", { name: "Ещё" }))
    const sheet = await screen.findByRole("dialog", { name: "Ещё" })
    expect(
      within(sheet).getByRole("button", { name: "Установить приложение" }),
    ).toBeInTheDocument()
  })
})
