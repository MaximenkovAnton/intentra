import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { useState } from "react"
import { describe, expect, it, vi } from "vitest"
import { i18n } from "../../i18n"
import { installShellApi, renderMiniRouter, SHELL_ROUTES } from "../../test/miniRouter"
import { UserMenu } from "./UserMenu"

const USER = { name: "Ada Lovelace", email: "ada@example.com", avatarUrl: null }

const Harness = ({
  onLogout,
  isAdmin = false,
}: {
  onLogout: () => void
  isAdmin?: boolean
}) => {
  const [open, setOpen] = useState(false)
  return (
    <UserMenu
      user={USER}
      isAdmin={isAdmin}
      open={open}
      onOpenChange={setOpen}
      onLogout={onLogout}
    />
  )
}

describe("UserMenu", () => {
  it("opens the account menu with workspace, settings and language/theme choices", async () => {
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
    expect(scope.getByRole("link", { name: "Пространство" })).toHaveAttribute(
      "href",
      "/workspace",
    )
    expect(scope.getByRole("link", { name: "Настройки" })).toHaveAttribute("href", "/settings")
    expect(scope.getByRole("button", { name: "Светлая" })).toBeInTheDocument()
    expect(scope.getByRole("button", { name: "Русский" })).toHaveAttribute("aria-pressed", "true")
    expect(scope.queryByRole("button", { name: /Alpha/ })).toBeNull()
    expect(scope.queryByRole("link", { name: "Агенты" })).toBeNull()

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
    expect(within(menu).getByRole("link", { name: "Агенты" })).toHaveAttribute(
      "href",
      "/agents",
    )
  })

  it("offers the language and theme controls in the account menu", async () => {
    await i18n.changeLanguage("ru")
    installShellApi()
    const user = userEvent.setup()
    await renderMiniRouter("/overview", () => <Harness onLogout={() => undefined} />, SHELL_ROUTES)

    await user.click(screen.getByRole("button", { name: /Меню пользователя/ }))
    const menu = await screen.findByRole("dialog", { name: /Меню пользователя/ })
    await user.click(within(menu).getByRole("button", { name: "English" }))
    expect(await screen.findByRole("dialog", { name: /User menu/ })).toBeInTheDocument()
    await i18n.changeLanguage("ru")
  })
})
