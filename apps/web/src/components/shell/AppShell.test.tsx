import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"
import { i18n } from "../../i18n"
import { installShellApi, renderMiniRouter, SHELL_ROUTES } from "../../test/miniRouter"
import { renderApp } from "../../test/render"
import { AppShell } from "./AppShell"

const readStyles = (name: string): string =>
  readFileSync(resolve(process.cwd(), "src/styles", name), "utf8")

describe("AppShell", () => {
  it("renders six-section navigation, the skip link and no bell", async () => {
    await i18n.changeLanguage("ru")
    installShellApi()
    const user = userEvent.setup()
    await renderMiniRouter("/projects/alpha", () => <AppShell />, SHELL_ROUTES)
    await screen.findAllByText("Alpha")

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
    expect(
      within(sidebar as HTMLElement)
        .getAllByRole("link")
        .filter((link) => link.getAttribute("aria-current") === "page"),
    ).toHaveLength(1)
    for (const label of ["Сегодня", "Интенты", "Проекты", "Runner’ы", "Память", "Настройки"]) {
      expect(within(sidebar as HTMLElement).getByRole("link", { name: label })).toBeInTheDocument()
    }

    expect(screen.getByRole("button", { name: "Новый интент" })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Поиск или команда" })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Меню пользователя" })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: /Alpha/ })).toHaveAttribute("aria-haspopup", "menu")
    expect(screen.getByText("Владелец")).toBeInTheDocument()

    expect(document.querySelectorAll('[aria-live="polite"]')).toHaveLength(3)
    expect(document.querySelector('a[href="/notifications"]')).toBeNull()
    expect(screen.queryByText(/уведомлен/i)).toBeNull()
    expect(screen.queryByLabelText(/колокол/i)).toBeNull()

    const tokens = readStyles("tokens.css")
    expect(tokens).toContain("--sidebar-width: 240px")
    expect(tokens).toContain("--rail-width: 72px")
    expect(tokens).toContain("--bottom-bar-height: 64px")
    expect(tokens).toContain("--touch-target: 44px")

    const shell = readStyles("shell.css")
    for (const literal of [
      "(max-width: 767px)",
      "(min-width: 768px)",
      "(max-width: 1199px)",
      "(min-width: 1200px)",
      ".p-shell__sidebar",
      ".p-shell__rail",
      ".p-shell__bottom",
      "env(safe-area-inset-bottom)",
      "scroll-padding-top",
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
