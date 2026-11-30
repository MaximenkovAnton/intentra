import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { useState } from "react"
import { describe, expect, it, vi } from "vitest"
import { i18n } from "../../i18n"
import { installShellApi, renderMiniRouter, SHELL_ROUTES } from "../../test/miniRouter"
import { UserMenu } from "./UserMenu"

const USER = { name: "Ada Lovelace", email: "ada@example.com", avatarUrl: null }
const PROJECTS = [
  { key: "alpha", name: "Alpha", role: "owner" as const, counts: { members: 2, runners: 3 } },
]

const Harness = ({
  onLogout,
  isAdmin = false,
  projects = PROJECTS,
}: {
  onLogout: () => void
  isAdmin?: boolean
  projects?: typeof PROJECTS
}) => {
  const [open, setOpen] = useState(false)
  return (
    <UserMenu
      user={USER}
      isAdmin={isAdmin}
      projects={projects}
      currentKey="alpha"
          open={open}
      onOpenChange={setOpen}
      onLogout={onLogout}
    />
  )
}

describe("UserMenu", () => {
  it("opens the account menu with projects and settings, without theme or language duplicate", async () => {
    await i18n.changeLanguage("ru")
    installShellApi()
    const onLogout = vi.fn()
    const user = userEvent.setup()
    await renderMiniRouter("/overview", () => <Harness onLogout={onLogout} />, SHELL_ROUTES)

    const trigger = screen.getByRole("button", { name: /Меню пользователя/ })
    await user.click(trigger)
    const menu = await screen.findByRole("dialog", { name: /Меню пользователя/ })
    const scope = within(menu)

    expect(scope.getByText("Ada Lovelace")).toBeInTheDocument()
    expect(scope.getByText("AL")).toBeInTheDocument()
    expect(scope.getByRole("button", { name: /Alpha/ })).toHaveAttribute("aria-current", "true")
    expect(scope.getByRole("link", { name: "Настройки" })).toHaveAttribute("href", "/settings")
    expect(scope.queryByRole("button", { name: "Светлая" })).toBeNull()
    expect(scope.queryByRole("button", { name: "Русский" })).toBeNull()
    expect(scope.queryByRole("link", { name: "Команда агентов" })).toBeNull()

    await user.keyboard("{Escape}")
    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: /Меню пользователя/ })).toBeNull()
    })
    expect(trigger).toHaveFocus()

    await user.click(trigger)
    const reopened = await screen.findByRole("dialog", { name: /Меню пользователя/ })
    await user.click(within(reopened).getByRole("button", { name: "Выйти" }))
    expect(onLogout).toHaveBeenCalledTimes(1)
  })

  it("shows the agent team link only for an instance admin", async () => {
    await i18n.changeLanguage("ru")
    installShellApi({ isAdmin: true })
    await renderMiniRouter("/overview", () => <Harness onLogout={() => undefined} isAdmin />, SHELL_ROUTES)

    await screen.getByRole("button", { name: /Меню пользователя/ }).click()
    const menu = await screen.findByRole("dialog", { name: /Меню пользователя/ })
    expect(within(menu).getByRole("link", { name: "Команда агентов" })).toHaveAttribute(
      "href",
      "/agents",
    )
  })

  it("hides the project section when the caller has no projects", async () => {
    await i18n.changeLanguage("ru")
    installShellApi()
    await renderMiniRouter(
      "/overview",
      () => <Harness onLogout={() => undefined} projects={[]} />,
      SHELL_ROUTES,
    )

    await screen.getByRole("button", { name: /Меню пользователя/ }).click()
    const menu = await screen.findByRole("dialog", { name: /Меню пользователя/ })
    expect(within(menu).queryByText("Проект")).toBeNull()
  })
})
