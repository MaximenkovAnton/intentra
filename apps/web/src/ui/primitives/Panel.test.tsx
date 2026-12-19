import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { useState } from "react"
import { describe, expect, it } from "vitest"
import { Panel } from "./Panel"

const Harness = () => {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Открыть панель
      </button>
      <Panel
        open={open}
        onOpenChange={setOpen}
        title="Артефакт"
        closeLabel="Закрыть"
        footer={<button type="button">Применить</button>}
      >
        <p>Содержимое панели.</p>
      </Panel>
    </>
  )
}

describe("Panel", () => {
  it("opens as a modal dialog and closes on Escape returning focus", async () => {
    const user = userEvent.setup()
    render(<Harness />)
    const trigger = screen.getByRole("button", { name: "Открыть панель" })

    await user.click(trigger)

    const panel = screen.getByRole("dialog")
    expect(panel).toHaveAttribute("aria-modal", "true")
    expect(panel).toHaveClass("p-panel")
    const labelledBy = panel.getAttribute("aria-labelledby")
    expect(labelledBy).toBeTruthy()
    expect(document.getElementById(labelledBy ?? "")).toHaveTextContent("Артефакт")
    expect(screen.getAllByRole("button", { name: "Закрыть" })).toHaveLength(2)
    expect(screen.getByRole("button", { name: "Применить" })).toBeInTheDocument()

    await user.keyboard("{Escape}")

    expect(screen.queryByRole("dialog")).toBeNull()
    expect(trigger).toHaveFocus()
  })
})
