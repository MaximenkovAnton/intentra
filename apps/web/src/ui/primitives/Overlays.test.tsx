import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"
import { Menu } from "./Menu"
import { Popover } from "./Popover"
import { Tooltip } from "./Tooltip"

const renderMenu = () => {
  const rename = vi.fn()
  const rotate = vi.fn()
  const remove = vi.fn()
  render(
    <Menu
      label="Действия"
      items={[
        { id: "rename", label: "Переименовать", onSelect: rename },
        { id: "rotate", label: "Ротировать токен", onSelect: rotate },
        { id: "remove", label: "Удалить", onSelect: remove },
      ]}
    />,
  )
  return { rename, rotate, remove }
}

describe("follows the menu, tooltip and popover keyboard contracts", () => {
  it("keeps the menu trigger wired and returns focus on Escape", async () => {
    const user = userEvent.setup()
    const { rename } = renderMenu()
    const trigger = screen.getByRole("button", { name: "Действия" })
    expect(trigger).toHaveAttribute("aria-haspopup", "menu")
    expect(trigger).toHaveAttribute("aria-expanded", "false")
    await user.click(trigger)
    expect(trigger).toHaveAttribute("aria-expanded", "true")
    const menu = screen.getByRole("menu")
    expect(trigger).toHaveAttribute("aria-controls", menu.id)
    expect(screen.getAllByRole("menuitem")).toHaveLength(3)
    await user.keyboard("{ArrowDown}")
    await user.keyboard("{ArrowDown}")
    expect(document.activeElement).toBe(screen.getByRole("menuitem", { name: "Ротировать токен" }))
    await user.keyboard("{ArrowUp}")
    expect(document.activeElement).toBe(screen.getByRole("menuitem", { name: "Переименовать" }))
    await user.keyboard("{End}")
    expect(document.activeElement).toBe(screen.getByRole("menuitem", { name: "Удалить" }))
    await user.keyboard("{Home}")
    expect(document.activeElement).toBe(screen.getByRole("menuitem", { name: "Переименовать" }))
    await user.keyboard("{Enter}")
    expect(rename).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole("menu")).toBeNull()
    expect(trigger).toHaveFocus()
    await user.click(trigger)
    await user.keyboard("{Escape}")
    expect(screen.queryByRole("menu")).toBeNull()
    expect(trigger).toHaveFocus()
  })

  it("exposes the tooltip on focus and keeps the text described", async () => {
    const user = userEvent.setup()
    render(
      <Tooltip content="Открыть настройки">
        <button type="button">Настройки</button>
      </Tooltip>,
    )
    const trigger = screen.getByRole("button", { name: "Настройки" })
    const describedBy = trigger.getAttribute("aria-describedby")
    expect(describedBy).toBeTruthy()
    const description = document.getElementById(describedBy ?? "")
    expect(description).toHaveTextContent("Открыть настройки")
    await user.tab()
    expect(trigger).toHaveFocus()
    await screen.findByRole("tooltip")
    expect(screen.getByRole("tooltip")).toHaveTextContent("Открыть настройки")
    await user.keyboard("{Escape}")
    await waitFor(() => {
      expect(screen.queryByRole("tooltip")).toBeNull()
    })
    expect(trigger).toHaveAttribute("aria-describedby", describedBy)
  })

  it("traps focus, closes on Escape and outside click, and returns focus for a dialog popover", async () => {
    const user = userEvent.setup()
    render(
      <Popover
        trigger={<button type="button">Фильтры</button>}
        label="Фильтры"
        closeLabel="Закрыть"
        role="dialog"
      >
        <input aria-label="Поиск" />
        <button type="button">Применить</button>
      </Popover>,
    )
    const trigger = screen.getByRole("button", { name: "Фильтры" })
    await user.click(trigger)
    const dialog = screen.getByRole("dialog")
    expect(dialog).toHaveAttribute("aria-label", "Фильтры")
    expect(trigger).toHaveAttribute("aria-expanded", "true")
    for (let step = 0; step < 4; step += 1) {
      await user.tab()
      expect(dialog).toContainElement(document.activeElement as HTMLElement)
    }
    await user.keyboard("{Escape}")
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull()
    })
    expect(trigger).toHaveFocus()
    await user.click(trigger)
    await screen.findByRole("dialog")
    fireEvent.pointerDown(document.body)
    fireEvent.click(document.body)
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull()
    })
    expect(trigger).toHaveFocus()
    await user.click(trigger)
    await screen.findByRole("dialog")
    await user.click(screen.getByRole("button", { name: "Закрыть" }))
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull()
    })
    expect(trigger).toHaveFocus()
  })

  it("renders a group popover without a dialog role", async () => {
    const user = userEvent.setup()
    render(
      <Popover
        trigger={<button type="button">Пригласить</button>}
        label="Приглашение"
        closeLabel="Закрыть"
        role="group"
      >
        <button type="button">Скопировать ссылку</button>
      </Popover>,
    )
    const trigger = screen.getByRole("button", { name: "Приглашение" })
    await user.click(trigger)
    expect(screen.getByRole("group")).toHaveAttribute("aria-label", "Приглашение")
    expect(screen.queryByRole("dialog")).toBeNull()
    await user.keyboard("{Escape}")
    await waitFor(() => {
      expect(screen.queryByRole("group")).toBeNull()
    })
    expect(trigger).toHaveFocus()
  })
})
