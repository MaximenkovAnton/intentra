import { render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"
import { StageRail } from "./StageRail"
import type { RailState, StageRailItem, StageRailProps } from "./StageRail"

const items: readonly StageRailItem[] = [
  { kind: "intake", label: "Приём", state: "done" },
  { kind: "spec", label: "Спека", state: "current" },
  { kind: "build", label: "Исполнение", state: "queued" },
]

const renderRail = (props: Partial<StageRailProps> = {}) =>
  render(
    <StageRail
      items={items}
      valueText="2 из 3: Спека"
      progressLabel="Прогресс по стадиям"
      {...props}
    />,
  )

describe("StageRail", () => {
  it("renders one listitem per item with its label", () => {
    renderRail()

    const listitems = screen.getAllByRole("listitem")
    expect(listitems).toHaveLength(items.length)
    expect(listitems.map((item) => item.textContent)).toEqual(items.map((item) => item.label))
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuemax", String(items.length))
  })

  it("marks the done and current items", () => {
    renderRail()

    const [done, current, queued] = screen.getAllByRole("listitem")
    expect(done).toHaveClass("p-stagerail__node--done")
    expect(done).not.toHaveAttribute("aria-current")
    expect(current).toHaveClass("p-stagerail__node--current")
    expect(current).toHaveAttribute("aria-current", "step")
    expect(queued).toHaveClass("p-stagerail__node")
    expect(queued).not.toHaveClass("p-stagerail__node--done")
    expect(queued).not.toHaveClass("p-stagerail__node--current")
  })

  it("exposes the progress values on the progressbar", () => {
    renderRail()

    const progressbar = screen.getByRole("progressbar", { name: "Прогресс по стадиям" })
    expect(progressbar).toHaveAttribute("aria-valuemin", "1")
    expect(progressbar).toHaveAttribute("aria-valuemax", "3")
    expect(progressbar).toHaveAttribute("aria-valuenow", "2")
    expect(progressbar).toHaveAttribute("aria-valuetext", "2 из 3: Спека")
  })

  it("renders the nodeLink output for each item", () => {
    const nodeLink = vi.fn((item: StageRailItem) => (
      <a href={`/stages/${item.kind}`}>{`${item.label} →`}</a>
    ))
    renderRail({ nodeLink })

    expect(nodeLink).toHaveBeenCalledTimes(items.length)
    expect(nodeLink).toHaveBeenCalledWith(items[1])
    expect(screen.getByRole("link", { name: "Спека →" })).toHaveAttribute("href", "/stages/spec")
  })

  it("adds the compact variant class", () => {
    const { container } = renderRail({ variant: "compact" })

    expect(container.querySelector("ol")).toHaveClass("p-stagerail--compact")
  })

  it.each<{ label: string; states: readonly RailState[]; expected: number }>([
    { label: "the last done item", states: ["done", "done", "queued"], expected: 2 },
    { label: "the first item when nothing is done", states: ["queued", "queued", "queued"], expected: 1 },
  ])("falls back to $label when no item is current", ({ states, expected }) => {
    const fallbackItems = states.map((state, index) => ({
      kind: `node-${index}`,
      label: `Узел ${index + 1}`,
      state,
    }))
    renderRail({ items: fallbackItems })

    const progressbar = screen.getByRole("progressbar")
    expect(progressbar).toHaveAttribute("aria-valuenow", String(expected))
    const shell = progressbar.parentElement
    expect(shell?.style.getPropertyValue("--stagerail-progress")).toBe(String(expected))
    expect(shell?.style.getPropertyValue("--stagerail-count")).toBe(String(states.length))
  })
})
