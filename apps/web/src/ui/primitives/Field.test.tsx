import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"
import { Input, Select, Textarea } from "./Field"

const cases = [
  { label: "Имя", error: "Укажите имя", role: "textbox", tag: "INPUT", placeholder: "Введите имя" },
  { label: "Описание", error: "Слишком короткое описание", role: "textbox", tag: "TEXTAREA" },
  { label: "Статус", error: "Выберите статус", role: "combobox", tag: "SELECT" },
] as const

const renderFields = () =>
  render(
    <form>
      <Input label="Имя" error="Укажите имя" placeholder="Введите имя" />
      <Textarea label="Описание" error="Слишком короткое описание" />
      <Select label="Статус" error="Выберите статус">
        <option value="open">Открыт</option>
        <option value="closed">Закрыт</option>
      </Select>
    </form>,
  )

describe("links labels and errors to every field", () => {
  it("links labels and errors to every field", () => {
    renderFields()
    for (const item of cases) {
      const field = screen.getByRole(item.role, { name: item.label })
      expect(field.tagName).toBe(item.tag)
      const label = screen.getByText(item.label)
      expect(label.tagName).toBe("LABEL")
      expect(label).toHaveAttribute("for", field.id)
      expect(field).toHaveAttribute("aria-invalid", "true")
      const error = document.getElementById(`${field.id}-error`)
      expect(error).not.toBeNull()
      expect(error).toHaveAttribute("role", "alert")
      expect(error?.textContent).toBe(item.error)
      expect(field.getAttribute("aria-describedby")?.split(" ")).toContain(`${field.id}-error`)
    }
    expect(screen.getByRole("combobox")).toHaveClass("p-select")
    expect(screen.getByRole("combobox").tagName).toBe("SELECT")
  })

  it("keeps the placeholder out of the accessible name", async () => {
    renderFields()
    const user = userEvent.setup()
    const field = screen.getByRole("textbox", { name: "Имя" })
    await user.type(field, "Ada")
    expect(field).toHaveValue("Ada")
    expect(screen.queryByRole("textbox", { name: "Введите имя" })).toBeNull()
  })

  it("links the hint and the error together", () => {
    render(<Input label="Почта" hint="Только внутренняя почта" error="Неверный адрес" />)
    const field = screen.getByRole("textbox", { name: "Почта" })
    const described = field.getAttribute("aria-describedby")?.split(" ") ?? []
    expect(described).toContain(`${field.id}-hint`)
    expect(described).toContain(`${field.id}-error`)
    expect(document.getElementById(`${field.id}-hint`)).toHaveTextContent("Только внутренняя почта")
    expect(document.getElementById(`${field.id}-error`)).toHaveTextContent("Неверный адрес")
  })

  it("marks a field valid when an error is absent", () => {
    render(<Input label="Комментарий" />)
    const field = screen.getByRole("textbox", { name: "Комментарий" })
    expect(field).not.toHaveAttribute("aria-invalid")
    expect(field).not.toHaveAttribute("aria-describedby")
  })
})
