import { act, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { CodeChip } from "./CodeChip"

const VALUE = "sha256:9f2c4d1e8a7b6c5d"
const clipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard")

describe("CodeChip", () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.useRealTimers()
    Object.defineProperty(navigator, "clipboard", clipboard ?? { value: undefined })
  })

  it("shows a prefix and copies the full value", async () => {
    vi.useFakeTimers()
    const writeText = vi.fn(() => Promise.resolve())
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    })
    render(<CodeChip value={VALUE} maxChars={12} copyLabel="Скопировать" copiedLabel="Скопировано" />)

    const code = document.querySelector(".p-codechip__text")
    expect(code?.textContent).toBe("sha256:9f2c4…")
    expect(code).toHaveAttribute("title", VALUE)

    const button = screen.getByRole("button", { name: "Скопировать" })
    await act(async () => {
      fireEvent.click(button)
    })
    expect(writeText).toHaveBeenCalledWith(VALUE)
    expect(screen.getByRole("button", { name: "Скопировано" })).toBeInTheDocument()

    act(() => {
      vi.advanceTimersByTime(1499)
    })
    expect(screen.getByRole("button", { name: "Скопировано" })).toBeInTheDocument()

    act(() => {
      vi.advanceTimersByTime(1)
    })
    expect(screen.getByRole("button", { name: "Скопировать" })).toBeInTheDocument()
  })
})
