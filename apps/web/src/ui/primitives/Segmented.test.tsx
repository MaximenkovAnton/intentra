import { render, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { useState } from "react"
import { describe, expect, it, vi } from "vitest"
import { Segmented } from "./Segmented"

const OPTIONS = [
  { value: "day", label: "День" },
  { value: "week", label: "Неделя" },
  { value: "month", label: "Месяц", count: 12 },
]

const Harness = ({ onChange }: { onChange: (value: string) => void }) => {
  const [value, setValue] = useState("day")
  return (
    <Segmented
      label="Период"
      options={OPTIONS}
      value={value}
      onChange={(next) => {
        setValue(next)
        onChange(next)
      }}
    />
  )
}

describe("Segmented", () => {
  it("keeps one pressed segment and moves with arrows", async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<Harness onChange={onChange} />)

    const group = screen.getByRole("group", { name: "Период" })
    const buttons = within(group).getAllByRole("button")
    expect(buttons.filter((button) => button.getAttribute("aria-pressed") === "true")).toHaveLength(1)
    expect(buttons[0]).toHaveAttribute("aria-pressed", "true")
    expect(within(buttons[2] as HTMLElement).getByText("12")).toBeInTheDocument()

    buttons[0]?.focus()
    await user.keyboard("{ArrowRight}")
    expect(onChange).toHaveBeenLastCalledWith("week")
    expect(buttons[1]).toHaveFocus()
    expect(buttons[1]).toHaveAttribute("aria-pressed", "true")
    expect(buttons[0]).toHaveAttribute("aria-pressed", "false")

    await user.keyboard("{End}")
    expect(onChange).toHaveBeenLastCalledWith("month")
    expect(buttons[2]).toHaveAttribute("aria-pressed", "true")
    expect(
      buttons.filter((button) => button.getAttribute("aria-pressed") === "true"),
    ).toHaveLength(1)
  })
})
