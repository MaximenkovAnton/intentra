import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"
import { IntentRow } from "./IntentRow"
import type { ProgressDotState } from "../../ui/primitives/ProgressDots"

const STATES: readonly ProgressDotState[] = [
  "done",
  "done",
  "done",
  "live",
  "queued",
  "queued",
  "queued",
  "queued",
  "queued",
  "queued",
]

const row = (props: { expanded?: boolean; onToggle?: () => void } = {}) => (
  <IntentRow
    title="Хранить интенты"
    href="/intents/i1"
    states={STATES}
    dotsLabel="Прогресс 4 из 10, есть работа в процессе"
    time="12:34"
    timeTitle="В текущем состоянии"
    toggleLabel="Свернуть подзадачи"
    depth={1}
    expanded={props.expanded ?? true}
    onToggle={props.onToggle}
  />
)

describe("IntentRow", () => {
  it("renders the row anatomy", () => {
    render(row())

    expect(screen.getByRole("link", { name: "Хранить интенты" })).toHaveAttribute(
      "href",
      "/intents/i1",
    )
    expect(
      screen.getByRole("img", { name: "Прогресс 4 из 10, есть работа в процессе" }),
    ).toBeInTheDocument()
    expect(screen.getByText("12:34")).toHaveAttribute("title", "В текущем состоянии")
    expect(document.querySelector(".p-intent-row")).toHaveAttribute("data-depth", "1")
    expect(screen.getByRole("button", { name: "Свернуть подзадачи" })).toHaveAttribute(
      "aria-expanded",
      "true",
    )
  })

  it("toggles the subtree", async () => {
    const user = userEvent.setup()
    const onToggle = vi.fn()
    const view = render(row({ onToggle }))

    await user.click(screen.getByRole("button", { name: "Свернуть подзадачи" }))
    expect(onToggle).toHaveBeenCalledTimes(1)

    view.rerender(row({ expanded: false, onToggle }))
    const toggle = screen.getByRole("button", { name: "Свернуть подзадачи" })
    expect(toggle).toHaveAttribute("aria-expanded", "false")
    expect(toggle).toHaveClass("p-intent-row__toggle--collapsed")
  })
})
