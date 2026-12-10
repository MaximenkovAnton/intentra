import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { useState } from "react"
import { describe, expect, it, vi } from "vitest"
import { Combobox } from "./Combobox"
import type { ComboboxOption } from "./Combobox"

const OPTIONS: ComboboxOption[] = [
  { value: "platform", label: "Платформа" },
  { value: "design", label: "Дизайн-система" },
  { value: "memory", label: "Память" },
]

const EMPTY_TEXT = "Ничего не нашлось. Попробуйте другое название."

const Harness = ({ onChange }: { onChange: (value: string) => void }) => {
  const [value, setValue] = useState("")
  return (
    <Combobox
      label="Проект"
      options={OPTIONS}
      value={value}
      onChange={(next) => {
        setValue(next)
        onChange(next)
      }}
      searchPlaceholder="Название проекта"
      emptyText={EMPTY_TEXT}
    />
  )
}

describe("Combobox", () => {
  it("filters options from the input and selects with the keyboard", async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<Harness onChange={onChange} />)
    const trigger = screen.getByRole("button", { name: /Проект/ })
    expect(trigger).toHaveAttribute("aria-expanded", "false")

    await user.click(trigger)
    expect(trigger).toHaveAttribute("aria-expanded", "true")
    const search = screen.getByRole("combobox", { name: "Проект" })
    expect(search).toHaveFocus()
    expect(search).toHaveAttribute("aria-expanded", "true")

    await user.type(search, "Дизайн")
    const options = screen.getAllByRole("option")
    expect(options).toHaveLength(1)
    expect(options[0]).toHaveTextContent("Дизайн-система")
    expect(search).toHaveAttribute("aria-activedescendant", options[0]?.id)

    await user.keyboard("{Enter}")
    expect(onChange).toHaveBeenCalledWith("design")
    expect(trigger).toHaveAttribute("aria-expanded", "false")
    expect(trigger).toHaveTextContent("Дизайн-система")
    expect(trigger).toHaveFocus()

    await user.click(trigger)
    await user.type(screen.getByRole("combobox", { name: "Проект" }), "zzz")
    expect(screen.queryAllByRole("option")).toHaveLength(0)
    expect(screen.getByText(EMPTY_TEXT)).toBeInTheDocument()

    await user.keyboard("{Escape}")
    expect(trigger).toHaveAttribute("aria-expanded", "false")
    expect(trigger).toHaveFocus()
  })
})
