import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"
import { i18n } from "../../i18n"
import { installApiMock, jsonResponse } from "../../test/apiMock"
import { meContext, today } from "../../test/fixtures"
import { installShellApi, renderMiniRouter, SHELL_ROUTES } from "../../test/miniRouter"
import { renderApp } from "../../test/render"
import { AppShell } from "./AppShell"

const readStyles = (name: string): string =>
  readFileSync(resolve(process.cwd(), "src/styles", name), "utf8")

const requestsTo = (fetchMock: ReturnType<typeof installApiMock>, method: string, path: string) =>
  fetchMock.mock.calls.filter(([request]) => {
    const url = new URL(request.url, "http://localhost")
    return request.method.toUpperCase() === method && url.pathname === path
  })

describe("AppShell", () => {
  it("resolves the shell from /api/me/context once", async () => {
    await i18n.changeLanguage("ru")
    installShellApi()
    const fetchMock = installApiMock({
      "GET /api/me/context": () => jsonResponse(meContext),
      "GET /api/auth/me": () => jsonResponse(meContext.user),
      "GET /api/today": () => jsonResponse(today),
    })
    const user = userEvent.setup()
    await renderMiniRouter("/today", () => <AppShell />, SHELL_ROUTES)
    await screen.findByRole("button", { name: /Alpha/ })
    await screen.findByText("Участники: 2 · Раннеры: 3")

    expect(requestsTo(fetchMock, "GET", "/api/me/context")).toHaveLength(1)
    expect(requestsTo(fetchMock, "GET", "/api/projects")).toHaveLength(0)
    expect(requestsTo(fetchMock, "GET", "/api/projects/alpha/members")).toHaveLength(0)
    expect(screen.getByText("Участники: 2 · Раннеры: 3")).toBeInTheDocument()
    expect(screen.getByText("Владелец")).toBeInTheDocument()

    const skipLink = screen.getByRole("link", { name: "Перейти к содержимому" })
    expect(skipLink).toHaveAttribute("href", "#main-content")
    const focusables = document.querySelectorAll("a, button, input, select, textarea")
    expect(focusables[0]).toBe(skipLink)

    const main = document.getElementById("main-content")
    expect(main?.tagName).toBe("MAIN")
    expect(main).toHaveAttribute("tabindex", "-1")
    await user.tab()
    expect(skipLink).toHaveFocus()
    await user.keyboard("{Enter}")
    expect(main).toHaveFocus()

    const sidebar = document.querySelector(".p-shell__sidebar")
    expect(sidebar).not.toBeNull()
    const sidebarLinks = within(sidebar as HTMLElement).getAllByRole("link")
    expect(sidebarLinks.map((link) => link.getAttribute("href"))).toEqual([
      "/today",
      "/intents",
      "/projects",
      "/runners",
      "/memory",
      "/settings",
    ])
    for (const label of ["Сегодня", "Интенты", "Проекты", "Runner’ы", "Память", "Настройки"]) {
      expect(within(sidebar as HTMLElement).getByRole("link", { name: label })).toBeInTheDocument()
    }

    expect(screen.getByRole("button", { name: "Новый интент" })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Поиск или команда" })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Меню пользователя" })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: /Alpha/ })).toHaveAttribute("aria-haspopup", "menu")
    expect(document.querySelectorAll('[aria-live="polite"]')).toHaveLength(3)
    expect(document.querySelector('a[href="/notifications"]')).toBeNull()

    const tokens = readStyles("tokens.css")
    expect(tokens).toContain("--sidebar-width: 240px")
    expect(tokens).toContain("--touch-target: 44px")

    const shell = readStyles("shell.css")
    for (const literal of [
      "(max-width: 767px)",
      "(min-width: 768px)",
      "(min-width: 1200px)",
      ".p-shell__sidebar",
      ".p-shell__bottom",
      "env(safe-area-inset-bottom)",
    ]) {
      expect(shell).toContain(literal)
    }
  })

  it("leaves the skip link first on the first paint of the real route graph", async () => {
    await i18n.changeLanguage("ru")
    installShellApi()
    const user = userEvent.setup()
    const view = renderApp("/today")

    expect(
      await screen.findByRole("heading", { name: "Сегодня", level: 1 }),
    ).not.toHaveFocus()

    await user.tab()
    expect(screen.getByRole("link", { name: "Перейти к содержимому" })).toHaveFocus()

    view.unmount()
  })
})
