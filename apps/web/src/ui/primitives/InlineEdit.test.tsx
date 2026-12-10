import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { useState } from "react"
import { describe, expect, it, vi } from "vitest"
import { InlineEdit } from "./InlineEdit"

const Harness = ({ onSave }: { onSave: (value: string) => void | Promise<void> }) => {
  const [value, setValue] = useState("Старое имя")
  return (
    <InlineEdit
      label="Название"
      value={value}
      onSave={async (next) => {
        await onSave(next)
        setValue(next)
      }}
      saveLabel="Сохранить"
      cancelLabel="Отмена"
      error="Не удалось сохранить"
    />
  )
}

describe("InlineEdit", () => {
  it("saves on Enter, cancels on Escape and rolls back a rejected save", async () => {
    const user = userEvent.setup()
    const saved = vi.fn()
    const view = render(<Harness onSave={saved} />)

    const valueButton = screen.getByRole("button", { name: "Название" })
    expect(valueButton).toHaveTextContent("Старое имя")

    await user.click(valueButton)
    await user.clear(screen.getByRole("textbox", { name: "Название" }))
    await user.type(screen.getByRole("textbox", { name: "Название" }), "Новое имя")
    await user.keyboard("{Enter}")

    await waitFor(() => {
      expect(saved).toHaveBeenCalledWith("Новое имя")
    })
    const savedButton = await screen.findByRole("button", { name: "Название" })
    expect(savedButton).toHaveTextContent("Новое имя")
    await waitFor(() => {
      expect(savedButton).toHaveFocus()
    })

    await user.click(savedButton)
    await user.clear(screen.getByRole("textbox", { name: "Название" }))
    await user.type(screen.getByRole("textbox", { name: "Название" }), "Отменённое")
    await user.keyboard("{Escape}")

    expect(saved).toHaveBeenCalledTimes(1)
    expect(screen.getByRole("button", { name: "Название" })).toHaveTextContent("Новое имя")

    view.unmount()

    const failing = vi.fn().mockRejectedValue(new Error("rejected"))
    render(<Harness onSave={failing} />)
    await user.click(screen.getByRole("button", { name: "Название" }))
    const failingInput = screen.getByRole("textbox", { name: "Название" })
    await user.clear(failingInput)
    await user.type(failingInput, "Новое имя")
    await user.keyboard("{Enter}")

    const alert = await screen.findByRole("alert")
    expect(alert).toHaveTextContent("Не удалось сохранить")
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Название" })).toHaveTextContent("Старое имя")
    })
  })
})
