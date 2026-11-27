import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { useState } from "react"
import { describe, expect, it } from "vitest"
import { Checkbox } from "./Checkbox"
import { RadioGroup } from "./Radio"
import { Switch } from "./Switch"

const SwitchHarness = () => {
  const [checked, setChecked] = useState(false)
  return <Switch checked={checked} onChange={setChecked} label="Уведомления" />
}

const CheckboxHarness = () => {
  const [checked, setChecked] = useState(false)
  return <Checkbox checked={checked} onChange={setChecked} label="Согласие" />
}

const RadioHarness = () => {
  const [value, setValue] = useState("")
  return (
    <RadioGroup
      label="Вариант ответа"
      value={value}
      onChange={setValue}
      options={[
        { value: "accept", label: "Принять" },
        { value: "reject", label: "Отклонить" },
        { value: "later", label: "Позже" },
      ]}
    />
  )
}

describe("toggles with the keyboard and exposes state", () => {
  it("toggles a switch with Space", async () => {
    const user = userEvent.setup()
    render(<SwitchHarness />)
    await user.tab()
    const control = screen.getByRole("switch", { name: "Уведомления" })
    expect(control).toHaveFocus()
    expect(control).toHaveAttribute("aria-checked", "false")
    await user.keyboard(" ")
    expect(control).toHaveAttribute("aria-checked", "true")
  })

  it("toggles a checkbox with Space", async () => {
    const user = userEvent.setup()
    render(<CheckboxHarness />)
    await user.tab()
    const control = screen.getByRole("checkbox", { name: "Согласие" })
    expect(control).toHaveFocus()
    expect(control).toHaveAttribute("aria-checked", "false")
    await user.keyboard(" ")
    expect(control).toHaveAttribute("aria-checked", "true")
  })

  it("names the radio group and moves the selection with Space and arrows", async () => {
    const user = userEvent.setup()
    render(<RadioHarness />)
    const group = screen.getByRole("radiogroup", { name: "Вариант ответа" })
    expect(group).toHaveAttribute("aria-labelledby")
    const radios = screen.getAllByRole("radio")
    expect(radios).toHaveLength(3)
    await user.tab()
    expect(radios[0]).toHaveFocus()
    await user.keyboard(" ")
    expect(screen.getByRole("radio", { name: "Принять" })).toHaveAttribute("aria-checked", "true")
    await user.keyboard("{ArrowRight>}")
    await waitFor(() => {
      expect(screen.getByRole("radio", { name: "Отклонить" })).toHaveAttribute("aria-checked", "true")
    })
    await user.keyboard("{/ArrowRight}")
    expect(screen.getByRole("radio", { name: "Принять" })).toHaveAttribute("aria-checked", "false")
    await waitFor(() => {
      expect(screen.getByRole("radio", { name: "Отклонить" })).toHaveFocus()
    })
    await user.keyboard("{ArrowDown>}")
    await waitFor(() => {
      expect(screen.getByRole("radio", { name: "Позже" })).toHaveAttribute("aria-checked", "true")
    })
    await user.keyboard("{/ArrowDown}")
    await waitFor(() => {
      expect(screen.getByRole("radio", { name: "Позже" })).toHaveFocus()
    })
  })

  it("keeps a disabled switch inert", async () => {
    const user = userEvent.setup()
    render(<Switch checked={false} onChange={() => {}} label="Уведомления" disabled />)
    await user.tab()
    expect(screen.getByRole("switch", { name: "Уведомления" })).not.toHaveFocus()
  })
})
