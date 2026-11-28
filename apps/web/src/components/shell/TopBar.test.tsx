import { screen, within } from "@testing-library/react"
import { createRef } from "react"
import { describe, expect, it } from "vitest"
import { i18n } from "../../i18n"
import { user } from "../../test/fixtures"
import { installShellApi, renderMiniRouter, SHELL_ROUTES } from "../../test/miniRouter"
import { TopBar } from "./TopBar"

const current = {
  projects: [
    { key: "alpha", name: "Alpha", role: "owner" as const, counts: { members: 2, runners: 3 } },
  ],
  currentKey: "alpha",
  currentName: "Alpha",
  role: "owner" as const,
}

describe("TopBar", () => {
  it("carries the project switcher, the palette trigger and the avatar, without a bell", async () => {
    await i18n.changeLanguage("ru")
    installShellApi()
    const paletteTriggerRef = createRef<HTMLButtonElement>()
    await renderMiniRouter(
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

    const header = document.querySelector(".p-topbar")
    expect(header).not.toBeNull()
    const scope = within(header as HTMLElement)
    expect(scope.getByRole("button", { name: /Alpha/ })).toHaveAttribute("aria-haspopup", "menu")
    expect(scope.getByRole("button", { name: "Поиск или команда" })).toBeInTheDocument()
    expect(scope.getByRole("button", { name: /Меню пользователя/ })).toHaveTextContent("AL")
    expect(scope.queryByText(/уведомлен/i)).toBeNull()
    expect(header?.querySelector('a[href="/notifications"]')).toBeNull()
    expect(screen.getByText("Владелец")).toBeInTheDocument()
    expect(screen.getByText("Участники: 2 · Раннеры: 3")).toBeInTheDocument()
  })
})
