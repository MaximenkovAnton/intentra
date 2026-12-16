import { render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { useState } from "react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { PriorityChip } from "./PriorityChip"
import type { PriorityLevel } from "./PriorityIcon"
import type { PriorityOption } from "./PriorityMenu"

const OPTIONS: PriorityOption[] = [
  { level: "urgent", label: "Срочный", consequence: "Вперёд всей очереди" },
  { level: "high", label: "Высокий", consequence: "Раньше обычных" },
  { level: "normal", label: "Обычный", consequence: "В порядке очереди" },
  { level: "low", label: "Низкий", consequence: "После обычных" },
]

const CHIP_NAME = "Приоритет: Высокий. Нажмите, чтобы изменить."

const stubMatchMedia = (matches: (query: string) => boolean) =>
  vi.spyOn(window, "matchMedia").mockImplementation(
    (query: string) =>
      ({
        matches: matches(query),
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      }) as MediaQueryList,
  )

const Harness = ({ onChange }: { onChange: (level: PriorityLevel) => void }) => {
  const [level, setLevel] = useState<PriorityLevel>("high")
  const current = OPTIONS.find((option) => option.level === level)
  return (
    <PriorityChip
      level={level}
      label={current?.label ?? ""}
      menuLabel={`Приоритет: ${current?.label ?? ""}. Нажмите, чтобы изменить.`}
      options={OPTIONS}
      onChange={(next) => {
        setLevel(next)
        onChange(next)
      }}
      sheetTitle="Приоритет"
      sheetCloseLabel="Закрыть"
    />
  )
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe("Priority", () => {
  it("renders four menuitemradio options with labels and consequences", async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<Harness onChange={onChange} />)

    const chip = screen.getByRole("button", { name: CHIP_NAME })
    expect(chip).toHaveTextContent("Высокий")
    expect(chip).toHaveAttribute("aria-haspopup", "menu")
    expect(chip.querySelector('[data-priority="high"]')).not.toBeNull()

    await user.click(chip)
    const items = screen.getAllByRole("menuitemradio")
    expect(items).toHaveLength(4)
    for (const [index, item] of items.entries()) {
      const option = OPTIONS[index]
      if (option === undefined) throw new Error("missing option")
      expect(within(item).getByText(option.label)).toBeInTheDocument()
      expect(within(item).getByText(option.consequence)).toBeInTheDocument()
    }
    const checked = items.filter((item) => item.getAttribute("aria-checked") === "true")
    expect(checked).toHaveLength(1)
    expect(checked[0]).toHaveTextContent("Высокий")

    screen.getByRole("menuitemradio", { name: /Срочный/ }).focus()
    await user.keyboard("{Enter}")
    expect(onChange).toHaveBeenCalledWith("urgent")
    await waitFor(() => {
      expect(screen.queryByRole("menu")).toBeNull()
    })
    await waitFor(() => {
      expect(screen.getByRole("button", { name: CHIP_NAME.replace("Высокий", "Срочный") })).toHaveFocus()
    })
  })

  it("opens a bottom sheet on a phone and moves through the options with the arrow keys", async () => {
    const user = userEvent.setup()
    stubMatchMedia((query) => query === "(max-width: 767px)")
    const onChange = vi.fn()
    render(<Harness onChange={onChange} />)

    const chip = screen.getByRole("button", { name: CHIP_NAME })
    expect(chip).toHaveAttribute("aria-haspopup", "dialog")
    await user.click(chip)

    const dialog = screen.getByRole("dialog", { name: "Приоритет" })
    expect(dialog).toBeVisible()
    const items = within(dialog).getAllByRole("menuitemradio")
    expect(items).toHaveLength(4)
    expect(items.map((item) => item.textContent)).toEqual([
      expect.stringContaining("Срочный"),
      expect.stringContaining("Высокий"),
      expect.stringContaining("Обычный"),
      expect.stringContaining("Низкий"),
    ])

    const checked = items[1]
    if (checked === undefined) throw new Error("missing selected option")
    await waitFor(() => {
      expect(checked).toHaveFocus()
    })
    await user.keyboard("{ArrowDown}")
    expect(items[2]).toHaveFocus()
    await user.keyboard("{ArrowUp}")
    expect(checked).toHaveFocus()
    await user.click(within(dialog).getByRole("menuitemradio", { name: /Срочный/ }))

    expect(onChange).toHaveBeenCalledWith("urgent")
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull()
    })
    await waitFor(() => {
      expect(screen.getByRole("button", { name: CHIP_NAME.replace("Высокий", "Срочный") })).toHaveFocus()
    })
  })
})
