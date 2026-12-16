import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { useState } from "react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { Dialog } from "./Dialog"
import { Sheet } from "./Sheet"

const primitivesCss = readFileSync(resolve(process.cwd(), "src/styles/primitives.css"), "utf8")
const tokensCss = readFileSync(resolve(process.cwd(), "src/styles/tokens.css"), "utf8")
const sheetSource = readFileSync(resolve(process.cwd(), "src/ui/primitives/Sheet.tsx"), "utf8")

const DialogHarness = () => {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Открыть диалог
      </button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title="Настроить раннер"
        closeLabel="Закрыть"
        footer={<button type="button">Сохранить</button>}
      >
        <button type="button">Проверить связь</button>
      </Dialog>
    </>
  )
}

const SheetHarness = () => {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Открыть лист
      </button>
      <Sheet
        open={open}
        onOpenChange={setOpen}
        title="Ответ на эскалацию"
        closeLabel="Закрыть"
        footer={<button type="button">Ответить</button>}
      >
        <button type="button">Позже</button>
      </Sheet>
    </>
  )
}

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

afterEach(() => {
  vi.restoreAllMocks()
})

describe("traps focus, closes on Escape and hands the sheet off at 768", () => {
  it("traps focus, closes on Escape and returns focus for the dialog", async () => {
    const user = userEvent.setup()
    render(<DialogHarness />)
    const opener = screen.getByRole("button", { name: "Открыть диалог" })
    await user.click(opener)
    const dialog = screen.getByRole("dialog")
    expect(dialog).toHaveAttribute("aria-modal", "true")
    const labelledBy = dialog.getAttribute("aria-labelledby")
    expect(labelledBy).toBeTruthy()
    expect(document.getElementById(labelledBy ?? "")).toHaveTextContent("Настроить раннер")
    const close = screen.getByRole("button", { name: "Закрыть" })
    expect(close).toHaveClass("p-dialog__close")
    expect(tokensCss).toContain("--touch-target: 44px")
    const closeStart = primitivesCss.indexOf(".p-dialog__close")
    expect(primitivesCss.slice(closeStart, primitivesCss.indexOf("}", closeStart))).toContain(
      "var(--touch-target)",
    )
    for (let step = 0; step < 4; step += 1) {
      await user.tab()
      expect(dialog).toContainElement(document.activeElement as HTMLElement)
    }
    await user.keyboard("{Escape}")
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull()
    })
    expect(opener).toHaveFocus()
  })

  it("closes on the close control and returns focus", async () => {
    const user = userEvent.setup()
    render(<DialogHarness />)
    const opener = screen.getByRole("button", { name: "Открыть диалог" })
    await user.click(opener)
    await user.click(screen.getByRole("button", { name: "Закрыть" }))
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull()
    })
    expect(opener).toHaveFocus()
  })

  it("presents the sheet as a bottom sheet below 768 px", async () => {
    const user = userEvent.setup()
    const media = stubMatchMedia((query) => query === "(max-width: 767px)")
    render(<SheetHarness />)
    await user.click(screen.getByRole("button", { name: "Открыть лист" }))
    const dialog = screen.getByRole("dialog")
    expect(dialog).toHaveAttribute("aria-modal", "true")
    expect(dialog).toHaveClass("p-dialog__content")
    expect(dialog.closest(".p-sheet--bottom")).not.toBeNull()
    expect(dialog.closest(".p-sheet")?.querySelector(".p-sheet__handle")).not.toBeNull()
    expect(screen.getByRole("button", { name: "Закрыть" })).toBeInTheDocument()
    expect(media).toHaveBeenCalledWith("(max-width: 767px)")
    expect(media).toHaveBeenCalledWith("(min-width: 1200px)")
    expect(sheetSource).toContain("768")
    expect(sheetSource).toContain("1200")
    expect(sheetSource).toContain("matchMedia")
  })

  it("closes the bottom sheet after a downward swipe", async () => {
    const user = userEvent.setup()
    stubMatchMedia((query) => query === "(max-width: 767px)")
    render(<SheetHarness />)
    await user.click(screen.getByRole("button", { name: "Открыть лист" }))
    const dialog = screen.getByRole("dialog")
    const handle = dialog.querySelector(".p-sheet__handle")
    if (handle === null) throw new Error("expected the sheet handle")

    fireEvent.pointerDown(handle, { pointerId: 1, clientY: 100, button: 0 })
    fireEvent.pointerMove(handle, { pointerId: 1, clientY: 220 })
    await waitFor(() => {
      expect(dialog.style.transform).toContain("translateY(120px)")
    })
    fireEvent.pointerUp(handle, { pointerId: 1, clientY: 220 })
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull()
    })
  })

  it("keeps the bottom-sheet entry animation separate from the drag transform", () => {
    const entryStart = primitivesCss.indexOf("@keyframes p-sheet-in-bottom")
    const exitStart = primitivesCss.indexOf("@keyframes p-sheet-out-bottom")
    const nextStart = primitivesCss.indexOf("@keyframes p-sheet-in-right")
    const entry = primitivesCss.slice(entryStart, exitStart)
    const exit = primitivesCss.slice(exitStart, nextStart)
    expect(entry).toContain("translate: 0 100%")
    expect(entry).not.toContain("transform:")
    expect(exit).toContain("translate: 0 100%")
    expect(exit).not.toContain("transform:")
  })

  it("keeps a short swipe open and resets the offset", async () => {
    const user = userEvent.setup()
    stubMatchMedia((query) => query === "(max-width: 767px)")
    render(<SheetHarness />)
    await user.click(screen.getByRole("button", { name: "Открыть лист" }))
    const dialog = screen.getByRole("dialog")
    const handle = dialog.querySelector(".p-sheet__handle")
    if (handle === null) throw new Error("expected the sheet handle")

    fireEvent.pointerDown(handle, { pointerId: 1, clientY: 100, button: 0 })
    fireEvent.pointerMove(handle, { pointerId: 1, clientY: 130 })
    fireEvent.pointerUp(handle, { pointerId: 1, clientY: 130 })
    await waitFor(() => {
      expect(screen.getByRole("dialog")).toBeInTheDocument()
    })
    expect(dialog.style.transform).toBe("")
  })

  it("renders a centered sheet at tablet width", async () => {
    const user = userEvent.setup()
    stubMatchMedia(() => false)
    render(<SheetHarness />)
    await user.click(screen.getByRole("button", { name: "Открыть лист" }))
    const dialog = screen.getByRole("dialog")
    expect(dialog).toHaveAttribute("aria-modal", "true")
    expect(dialog).toHaveClass("p-dialog__content")
    expect(dialog.closest(".p-sheet--center")).not.toBeNull()
    expect(dialog.closest(".p-sheet")?.querySelector(".p-sheet__handle")).toBeNull()
    const labelledBy = dialog.getAttribute("aria-labelledby")
    expect(document.getElementById(labelledBy ?? "")).toHaveTextContent("Ответ на эскалацию")
  })

  it("renders a side sheet on desktop", async () => {
    const user = userEvent.setup()
    stubMatchMedia((query) => query === "(min-width: 1200px)")
    render(<SheetHarness />)
    await user.click(screen.getByRole("button", { name: "Открыть лист" }))
    const dialog = screen.getByRole("dialog")
    expect(dialog).toHaveAttribute("aria-modal", "true")
    expect(dialog.closest(".p-sheet--side")).not.toBeNull()
    expect(dialog.closest(".p-sheet")?.querySelector(".p-sheet__handle")).toBeNull()
  })
})
