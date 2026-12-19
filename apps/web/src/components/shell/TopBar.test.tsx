import { screen, within } from "@testing-library/react"
import { createRef } from "react"
import { describe, expect, it } from "vitest"
import { i18n } from "../../i18n"
import { user } from "../../test/fixtures"
import { installShellApi, renderMiniRouter, SHELL_ROUTES } from "../../test/miniRouter"
import { TopBar } from "./TopBar"

const topBar = (props: { userMenuOpen?: boolean } = {}) => (
  <TopBar
    user={user}
    isAdmin={false}
    paletteOpen={false}
    paletteTriggerRef={createRef<HTMLButtonElement>()}
    onOpenPalette={() => undefined}
    userMenuOpen={props.userMenuOpen ?? false}
    onUserMenuOpenChange={() => undefined}
    onLogout={() => undefined}
  />
)

describe("TopBar", () => {
  it("carries the mobile mark, the compact search and the tools", async () => {
    await i18n.changeLanguage("ru")
    installShellApi()
    await renderMiniRouter("/overview", () => topBar(), SHELL_ROUTES)

    const header = document.querySelector(".p-topbar")
    expect(header).not.toBeNull()
    const scope = within(header as HTMLElement)
    expect(header?.querySelector(".p-brand-lockup")).toBeNull()
    const mark = scope.getByRole("link", { name: "Intentra" })
    expect(mark).toHaveClass("p-topbar__mark")
    expect(mark).toHaveAttribute("href", "/work")
    const paletteTrigger = scope.getByRole("button", { name: "Поиск или команда ⌘K" })
    expect(paletteTrigger).toBeInTheDocument()
    expect(document.querySelector(".p-palette-trigger__shortcut")?.textContent).toBe("⌘K")
    expect(scope.getByRole("button", { name: "Уведомления" })).toBeInTheDocument()
    expect(scope.getByRole("button", { name: /Меню пользователя/ })).toHaveTextContent("AL")
    expect(scope.queryByRole("button", { name: /Alpha/ })).toBeNull()
    expect(scope.queryByRole("link", { name: "Проекты" })).toBeNull()
  })

  it("keeps language and theme choices inside the account menu", async () => {
    await i18n.changeLanguage("ru")
    installShellApi()
    await renderMiniRouter("/overview", () => topBar({ userMenuOpen: true }), SHELL_ROUTES)

    const menu = await screen.findByRole("dialog", { name: /Меню пользователя/ })
    const scope = within(menu)
    expect(scope.getByRole("button", { name: "Русский" })).toHaveAttribute("aria-pressed", "true")
    expect(scope.getByRole("button", { name: "Светлая" })).toBeInTheDocument()
    expect(scope.queryByRole("button", { name: /Alpha/ })).toBeNull()
  })
})
