import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { useState } from "react"
import { describe, expect, it, vi } from "vitest"
import { i18n } from "../../i18n"
import { renderMiniRouter, SHELL_ROUTES } from "../../test/miniRouter"
import { UserMenu } from "./UserMenu"

const USER = { name: "Ada Lovelace", email: "ada@example.com", avatarUrl: null }

const Harness = ({ onLogout }: { onLogout: () => void }) => {
  const [open, setOpen] = useState(false)
  return (
    <UserMenu user={USER} open={open} onOpenChange={setOpen} onLogout={onLogout} />
  )
}

describe("UserMenu", () => {
  it("opens the avatar menu, changes theme and calls the logout handler", async () => {
    await i18n.changeLanguage("ru")
    const onLogout = vi.fn()
    const user = userEvent.setup()
    await renderMiniRouter("/today", () => <Harness onLogout={onLogout} />, SHELL_ROUTES)

    const trigger = screen.getByRole("button", { name: "Меню пользователя" })
    await user.click(trigger)
    const menu = await screen.findByRole("dialog", { name: "Меню пользователя" })
    const scope = within(menu)

    expect(scope.getByText("Ada Lovelace")).toBeInTheDocument()
    expect(scope.getByText("AL")).toBeInTheDocument()
    expect(scope.getByRole("link", { name: "Настройки" })).toHaveAttribute("href", "/settings")
    for (const label of ["Русский", "English", "Светлая", "Тёмная", "Системная", "Выйти"]) {
      expect(scope.getByRole("button", { name: label })).toBeInTheDocument()
    }

    await user.click(scope.getByRole("button", { name: "Светлая" }))
    expect(document.documentElement.dataset.theme).toBe("light")
    await user.click(scope.getByRole("button", { name: "Тёмная" }))
    expect(document.documentElement.dataset.theme).toBe("dark")

    await user.keyboard("{Escape}")
    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "Меню пользователя" })).toBeNull()
    })
    expect(trigger).toHaveFocus()

    await user.click(trigger)
    const reopened = await screen.findByRole("dialog", { name: "Меню пользователя" })
    await user.click(within(reopened).getByRole("button", { name: "Выйти" }))
    expect(onLogout).toHaveBeenCalledTimes(1)
  })
})
