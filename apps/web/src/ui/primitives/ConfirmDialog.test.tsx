import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { useState } from "react"
import { describe, expect, it, vi } from "vitest"
import { ConfirmDialog } from "./ConfirmDialog"

const Harness = ({ onConfirm }: { onConfirm: () => void }) => {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Удалить участника
      </button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title="Удалить участника?"
        closeLabel="Закрыть"
        confirmLabel="Удалить"
        cancelLabel="Оставить"
        onConfirm={onConfirm}
      >
        <p>Участник потеряет доступ к пространству.</p>
      </ConfirmDialog>
    </>
  )
}

describe("ConfirmDialog", () => {
  it("focuses the safe action and calls the confirm handler only on confirmation", async () => {
    const user = userEvent.setup()
    const onConfirm = vi.fn()
    render(<Harness onConfirm={onConfirm} />)

    await user.click(screen.getByRole("button", { name: "Удалить участника" }))
    const dialog = screen.getByRole("dialog", { name: "Удалить участника?" })
    expect(dialog).toBeVisible()
    expect(dialog).toHaveClass("p-dialog__content--top")
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Оставить" })).toHaveFocus()
    })
    expect(onConfirm).not.toHaveBeenCalled()

    await user.click(screen.getByRole("button", { name: "Удалить" }))
    expect(onConfirm).toHaveBeenCalledTimes(1)
  })

  it("closes from the safe action without confirming", async () => {
    const user = userEvent.setup()
    const onConfirm = vi.fn()
    render(<Harness onConfirm={onConfirm} />)

    await user.click(screen.getByRole("button", { name: "Удалить участника" }))
    await user.click(screen.getByRole("button", { name: "Оставить" }))
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull()
    })
    expect(onConfirm).not.toHaveBeenCalled()
  })
})
