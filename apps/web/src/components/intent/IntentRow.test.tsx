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
    onToggle={props.onToggle ?? vi.fn()}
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

  it("renders the compact case without time", () => {
    render(
      <IntentRow
        title="Собирать UI"
        href="/intents/i1"
        states={STATES}
        dotsLabel="Прогресс 4 из 10, есть работа в процессе"
      />,
    )

    expect(document.querySelector(".p-intent-row--no-time")).not.toBeNull()
    expect(document.querySelector(".p-intent-row--no-toggle")).not.toBeNull()
    expect(document.querySelector(".p-intent-row time")).toBeNull()
  })

  it("renders a row action next to the summary", () => {
    render(
      <IntentRow
        title="Собирать UI"
        href="/intents/i1"
        states={STATES}
        dotsLabel="Прогресс 4 из 10, есть работа в процессе"
        actions={<button type="button">Открыть деталь</button>}
      />,
    )

    expect(screen.getByRole("button", { name: "Открыть деталь" })).toBeInTheDocument()
    expect(document.querySelector(".p-intent-row__actions")).not.toBeNull()
  })

  it("renders a typed title link and drops the toggle when there is no subtree", () => {
    render(
      <IntentRow
        title="Хранить интенты"
        titleLink={
          <a className="p-intent-row__title" href="/intents/i1">
            Хранить интенты
          </a>
        }
        states={STATES}
        dotsLabel="Прогресс 4 из 10, есть работа в процессе"
        time="12:34"
        timeTitle="В текущем состоянии"
      />,
    )

    expect(screen.getByRole("link", { name: "Хранить интенты" })).toHaveAttribute(
      "href",
      "/intents/i1",
    )
    expect(document.querySelector(".p-intent-row--no-toggle")).not.toBeNull()
    expect(screen.queryByRole("button", { name: "Свернуть подзадачи" })).toBeNull()
  })
})
