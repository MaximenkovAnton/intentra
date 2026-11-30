import { screen, within } from "@testing-library/react"
import { createRef } from "react"
import { describe, expect, it } from "vitest"
import { i18n } from "../../i18n"
import { user } from "../../test/fixtures"
import { installShellApi, renderMiniRouter, SHELL_ROUTES } from "../../test/miniRouter"
import { TopBar } from "./TopBar"

const projects = [
  { key: "alpha", name: "Alpha", role: "owner" as const, counts: { members: 2, runners: 3 } },
]

const topBar = (props: { userMenuOpen?: boolean } = {}) => (
  <TopBar
    projects={projects}
    currentKey="alpha"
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
  it("carries only the brand, the palette trigger, the bell and the account menu", async () => {
    await i18n.changeLanguage("ru")
    installShellApi()
    await renderMiniRouter("/today", () => topBar(), SHELL_ROUTES)

    const header = document.querySelector(".p-topbar")
    expect(header).not.toBeNull()
    const scope = within(header as HTMLElement)
    expect(scope.getByRole("link", { name: "Intentra" })).toHaveAttribute("href", "/today")
    expect(scope.getByRole("button", { name: "Поиск или команда" })).toBeInTheDocument()
    expect(scope.getByRole("button", { name: "Уведомления" })).toBeInTheDocument()
    expect(scope.getByRole("button", { name: /Меню пользователя/ })).toHaveTextContent("AL")
    expect(scope.queryByRole("button", { name: /Alpha/ })).toBeNull()
    expect(scope.queryByRole("link", { name: "Проекты" })).toBeNull()
  })

  it("keeps the project list inside the account menu", async () => {
    await i18n.changeLanguage("ru")
    installShellApi()
    await renderMiniRouter("/today", () => topBar({ userMenuOpen: true }), SHELL_ROUTES)

    const header = document.querySelector(".p-topbar")
    const menu = await screen.findByRole("dialog", { name: /Меню пользователя/ })
    const item = within(menu).getByRole("button", { name: /Alpha/ })
    expect(within(item).getByText("Владелец")).toBeInTheDocument()
    expect(within(item).getByText("Участники: 2 · Раннеры: 3")).toBeInTheDocument()
    expect(within(header as HTMLElement).queryByRole("button", { name: /Alpha/ })).toBeNull()
  })
})
