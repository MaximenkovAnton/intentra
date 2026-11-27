import { screen, within } from "@testing-library/react"
import { createRef } from "react"
import { describe, expect, it } from "vitest"
import { i18n } from "../../i18n"
import type { user as userFixture } from "../../test/fixtures"
import { installShellApi, renderMiniRouter, SHELL_ROUTES } from "../../test/miniRouter"
import { TopBar } from "./TopBar"

const current = {
  projects: [{ key: "alpha", name: "Alpha" }],
  currentKey: "alpha",
  currentName: "Alpha",
  role: "owner" as const,
}

type FixtureUser = typeof userFixture

const renderTopBar = async (user: FixtureUser) => {
  const paletteTriggerRef = createRef<HTMLButtonElement>()
  return renderMiniRouter(
    "/projects/alpha",
    () => (
      <TopBar
        {...current}
        user={user}
        paletteOpen={false}
        paletteTriggerRef={paletteTriggerRef}
        onOpenPalette={() => undefined}
        userMenuOpen={false}
        onUserMenuOpenChange={() => undefined}
        onLogout={() => undefined}
      />
    ),
    SHELL_ROUTES,
  )
}

describe("TopBar", () => {
  it("carries the project switcher, the palette trigger and the avatar, without a bell", async () => {
    await i18n.changeLanguage("ru")
    installShellApi()
    await renderTopBar({
      id: "00000000-0000-4000-8000-000000000002",
      email: "ada@example.com",
      name: "Ada Lovelace",
      avatarUrl: null,
      locale: "ru",
      isAdmin: false,
    })

    const header = document.querySelector(".p-topbar")
    expect(header).not.toBeNull()
    const scope = within(header as HTMLElement)
    expect(scope.getByRole("button", { name: /Alpha/ })).toHaveAttribute("aria-haspopup", "menu")
    expect(scope.getByRole("button", { name: "Поиск или команда" })).toBeInTheDocument()
    expect(scope.getByRole("button", { name: "Меню пользователя" })).toHaveTextContent("AL")
    expect(scope.queryByText(/уведомлен/i)).toBeNull()
    expect(header?.querySelector('a[href="/notifications"]')).toBeNull()
    expect(screen.getByText("Владелец")).toBeInTheDocument()
  })
})
