import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"
import { Dialog } from "./Dialog"
import { Listbox } from "./Listbox"
import type { ListboxOption } from "./Listbox"

const OPTIONS: ListboxOption[] = [
  { value: "intake", label: "Приём" },
  { value: "build", label: "Исполнение" },
  { value: "review", label: "Проверка" },
]

describe("Listbox", () => {
  it("selects an option with the pointer", async () => {
    const user = userEvent.setup()
    const onValueChange = vi.fn()
    render(
      <Listbox label="Стадия" options={OPTIONS} onValueChange={onValueChange} />,
    )

    const trigger = screen.getByRole("button", { name: /Стадия/ })
    expect(trigger).toHaveAttribute("aria-haspopup", "listbox")
    expect(trigger).toHaveAttribute("aria-expanded", "false")

    await user.click(trigger)
    expect(trigger).toHaveAttribute("aria-expanded", "true")
    const options = screen.getAllByRole("option")
    expect(options.map((option) => option.textContent)).toEqual([
      "Приём",
      "Исполнение",
      "Проверка",
    ])
    expect(options.filter((option) => option.getAttribute("aria-selected") === "true")).toEqual([])

    await user.click(screen.getByRole("option", { name: "Исполнение" }))
    expect(onValueChange).toHaveBeenCalledWith("build")
    expect(trigger).toHaveAttribute("aria-expanded", "false")
  })

  it("opens the list with ArrowDown", async () => {
    const user = userEvent.setup()
    render(<Listbox label="Стадия" options={OPTIONS} onValueChange={vi.fn()} />)

    const trigger = screen.getByRole("button", { name: /Стадия/ })
    trigger.focus()
    await user.keyboard("{ArrowDown}")

    expect(trigger).toHaveAttribute("aria-expanded", "true")
    expect(screen.getByRole("option", { name: "Приём" })).toBeInTheDocument()
  })

  it("keeps a surrounding dialog open on Escape while the list is open", async () => {
    const user = userEvent.setup()
    const onOpenChange = vi.fn()
    const onValueChange = vi.fn()
    render(
      <Dialog open onOpenChange={onOpenChange} title="Подключить раннер" closeLabel="Закрыть">
        <Listbox label="Проект" options={OPTIONS} value="intake" onValueChange={onValueChange} />
      </Dialog>,
    )

    const trigger = screen.getByRole("button", { name: /Проект/ })
    await user.click(trigger)
    expect(trigger).toHaveAttribute("aria-expanded", "true")

    await user.keyboard("{Escape}")
    expect(trigger).toHaveAttribute("aria-expanded", "false")
    expect(onValueChange).not.toHaveBeenCalled()
    expect(onOpenChange).not.toHaveBeenCalled()
    expect(screen.getByRole("dialog")).toBeInTheDocument()

    await user.keyboard("{Escape}")
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it("supports the listbox keyboard contract", async () => {
    const user = userEvent.setup()
    const onValueChange = vi.fn()
    const view = render(
      <>
        <Listbox label="Стадия" options={OPTIONS} value="intake" onValueChange={onValueChange} />
        <input aria-label="Поле" />
      </>,
    )

    const trigger = screen.getByRole("button", { name: /Стадия/ })
    trigger.focus()
    await user.keyboard("{Enter}")
    expect(trigger).toHaveAttribute("aria-expanded", "true")
    expect(screen.getByRole("option", { name: "Приём" })).toHaveAttribute(
      "aria-selected",
      "true",
    )

    await user.keyboard("{ArrowDown}")
    expect(screen.getByRole("option", { name: "Исполнение" })).toHaveFocus()
    await user.keyboard("{ArrowUp}")
    expect(screen.getByRole("option", { name: "Приём" })).toHaveFocus()
    await user.keyboard("{End}")
    expect(screen.getByRole("option", { name: "Проверка" })).toHaveFocus()
    await user.keyboard("{Home}")
    expect(screen.getByRole("option", { name: "Приём" })).toHaveFocus()
    await user.keyboard("{End}")
    await user.keyboard("{Enter}")
    expect(onValueChange).toHaveBeenCalledWith("review")
    expect(trigger).toHaveAttribute("aria-expanded", "false")

    await user.keyboard("{Enter}")
    await user.keyboard("{Escape}")
    expect(onValueChange).toHaveBeenCalledTimes(1)
    expect(trigger).toHaveAttribute("aria-expanded", "false")

    await user.keyboard(" ")
    expect(trigger).toHaveAttribute("aria-expanded", "true")
    await user.click(document.body)
    expect(trigger).toHaveAttribute("aria-expanded", "false")
    expect(onValueChange).toHaveBeenCalledTimes(1)

    view.unmount()
  })
})
