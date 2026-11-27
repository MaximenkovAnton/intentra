import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import type { UserEvent } from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"
import { i18n } from "../../i18n"
import { installShellApi, renderMiniRouter, SHELL_ROUTES } from "../../test/miniRouter"
import { AppShell } from "./AppShell"

const PALETTE = "Команда или переход"

const openPalette = async (user: UserEvent) => {
  await user.keyboard("{Control>}k{/Control}")
  const dialog = await screen.findByRole("dialog", { name: PALETTE })
  const input = within(dialog).getByRole("combobox", { name: "Поиск или команда" })
  await waitFor(() => {
    expect(input).toHaveFocus()
  })
  return { dialog, input }
}

describe("CommandPalette", () => {
  it("opens with the keyboard, filters, navigates and traps Tab", async () => {
    await i18n.changeLanguage("ru")
    installShellApi()
    const user = userEvent.setup()
    const router = await renderMiniRouter("/today", () => <AppShell />, SHELL_ROUTES)

    const { dialog, input } = await openPalette(user)
    expect(within(dialog).getByText("Действия")).toBeInTheDocument()
    expect(within(dialog).getByText("Перейти")).toBeInTheDocument()
    const firstActive = input.getAttribute("aria-activedescendant")
    expect(firstActive).not.toBeNull()
    await user.keyboard("{ArrowDown}")
    expect(input.getAttribute("aria-activedescendant")).not.toBe(firstActive)
    await user.keyboard("{ArrowUp}")
    expect(input.getAttribute("aria-activedescendant")).toBe(firstActive)

    await user.clear(input)
    await user.type(input, "Память")
    await user.keyboard("{Enter}")
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/memory")
    })
    expect(screen.queryByRole("dialog", { name: PALETTE })).toBeNull()

    const openSpy = vi.spyOn(window, "open").mockImplementation(() => null)
    const reopened = await openPalette(user)
    await user.clear(reopened.input)
    await user.type(reopened.input, "Проекты")
    await user.keyboard("{Control>}{Enter}{/Control}")
    expect(openSpy).toHaveBeenCalledWith("/projects", "_blank", "noopener,noreferrer")
    expect(screen.queryByRole("dialog", { name: PALETTE })).toBeNull()
    openSpy.mockRestore()

    const trigger = screen.getByRole("button", { name: "Поиск или команда" })
    await user.click(trigger)
    await screen.findByRole("dialog", { name: PALETTE })
    await user.keyboard("{Escape}")
    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: PALETTE })).toBeNull()
    })
    expect(trigger).toHaveFocus()

    await user.click(trigger)
    const trapped = await screen.findByRole("dialog", { name: PALETTE })
    const trappedInput = within(trapped).getByRole("combobox", { name: "Поиск или команда" })
    await waitFor(() => {
      expect(trappedInput).toHaveFocus()
    })
    for (let index = 0; index < 6; index += 1) {
      await user.tab()
      expect(trapped.contains(document.activeElement)).toBe(true)
    }
    await user.keyboard("{Escape}")
    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: PALETTE })).toBeNull()
    })

    await user.click(trigger)
    const empty = await screen.findByRole("dialog", { name: PALETTE })
    const emptyInput = within(empty).getByRole("combobox", { name: "Поиск или команда" })
    await user.clear(emptyInput)
    await user.type(emptyInput, "zzzz")
    expect(
      screen.getByText("Ничего не нашлось. Попробуйте название интента, проекта или действие."),
    ).toBeInTheDocument()
    await user.keyboard("{Escape}")

    await user.click(screen.getByRole("button", { name: "Ещё" }))
    await screen.findByRole("dialog", { name: "Ещё" })
    await user.keyboard("{Control>}k{/Control}")
    expect(screen.queryByRole("dialog", { name: PALETTE })).toBeNull()
    await user.keyboard("{Escape}")
    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "Ещё" })).toBeNull()
    })

    await user.click(screen.getByRole("button", { name: "Меню пользователя" }))
    await screen.findByRole("dialog", { name: "Меню пользователя" })
    await user.keyboard("{Control>}k{/Control}")
    expect(screen.queryByRole("dialog", { name: PALETTE })).toBeNull()
  })

  it("applies the theme and language actions", async () => {
    await i18n.changeLanguage("ru")
    installShellApi()
    const user = userEvent.setup()
    await renderMiniRouter("/today", () => <AppShell />, SHELL_ROUTES)

    const runAction = async (
      triggerName: string,
      label: string,
      paletteName: string,
      inputName: string,
    ) => {
      await user.click(screen.getByRole("button", { name: triggerName }))
      const dialog = await screen.findByRole("dialog", { name: paletteName })
      const input = within(dialog).getByRole("combobox", { name: inputName })
      await waitFor(() => {
        expect(input).toHaveFocus()
      })
      await user.type(input, label)
      await user.keyboard("{Enter}")
      await waitFor(() => {
        expect(screen.queryByRole("dialog", { name: paletteName })).toBeNull()
      })
    }

    await runAction("Поиск или команда", "Тема: тёмная", PALETTE, "Поиск или команда")
    expect(document.documentElement.dataset.theme).toBe("dark")
    expect(window.localStorage.getItem("intentra.theme")).toBe("dark")

    await runAction("Поиск или команда", "Тема: светлая", PALETTE, "Поиск или команда")
    expect(document.documentElement.dataset.theme).toBe("light")

    await runAction("Поиск или команда", "Язык: English", PALETTE, "Поиск или команда")
    expect(document.documentElement.lang).toBe("en")
    expect(window.localStorage.getItem("intentra.language")).toBe("en")

    await runAction(
      "Search or command",
      "Language: Russian",
      "Command or go to",
      "Search or command",
    )
    expect(document.documentElement.lang).toBe("ru")
  })
})
