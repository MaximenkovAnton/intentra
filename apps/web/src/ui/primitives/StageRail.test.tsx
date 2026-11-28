import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import { StageRail } from "./StageRail"
import type { RailNode, StageKind } from "./StageRail"

const labels: Record<RailNode, string> = {
  intake: "Приём",
  spec: "Спека",
  spec_critic: "Критик",
  plan: "План",
  build: "Исполнение",
  review: "Своя проверка",
  accept: "Приёмка",
}

const nodeTexts = ["Приём", "Спека", "Критик", "План", "Исполнение", "Своя проверка", "Приёмка"]

const mappings: Array<[StageKind, number]> = [
  ["intake", 0],
  ["spec", 1],
  ["spec_critic", 2],
  ["plan", 3],
  ["build", 4],
  ["review", 5],
  ["verify", 5],
  ["accept", 6],
]

describe("StageRail", () => {
  it("maps the eight StageKinds onto seven labelled nodes", () => {
    for (const [kind, expectedIndex] of mappings) {
      const { unmount } = render(
        <StageRail labels={labels} current={kind} valueText="5 из 7: Исполнение" progressLabel="Прогресс по стадиям" />,
      )
      const items = screen.getAllByRole("listitem")
      expect(items).toHaveLength(7)
      expect(items.map((item) => item.textContent)).toEqual(nodeTexts)
      const currentItems = items.filter((item) => item.getAttribute("aria-current") === "step")
      expect(currentItems).toHaveLength(1)
      expect(items[expectedIndex]).toBe(currentItems[0])
      const progressbars = screen.getAllByRole("progressbar")
      expect(progressbars).toHaveLength(1)
      expect(progressbars[0]).toHaveAccessibleName("Прогресс по стадиям")
      expect(progressbars[0]).toHaveAttribute("aria-valuemin", "1")
      expect(progressbars[0]).toHaveAttribute("aria-valuemax", "7")
      expect(progressbars[0]).toHaveAttribute("aria-valuenow", String(expectedIndex + 1))
      unmount()
    }

    const fullView = render(
      <StageRail labels={labels} current="build" valueText="5 из 7: Исполнение" progressLabel="Прогресс по стадиям" />,
    )
    const fullTexts = screen.getAllByRole("listitem").map((item) => item.textContent)
    fullView.unmount()

    const { container, unmount } = render(
      <StageRail
        labels={labels}
        current="build"
        valueText="5 из 7: Исполнение"
        progressLabel="Прогресс по стадиям"
        variant="compact"
      />,
    )
    const compactItems = screen.getAllByRole("listitem")
    expect(compactItems).toHaveLength(7)
    expect(compactItems.map((item) => item.textContent)).toEqual(fullTexts)

    const progressbars = screen.getAllByRole("progressbar")
    expect(progressbars).toHaveLength(1)
    const progressbar = progressbars[0]!
    expect(progressbar).toHaveAttribute("aria-valuemin", "1")
    expect(progressbar).toHaveAttribute("aria-valuemax", "7")
    expect(progressbar).toHaveAttribute("aria-valuenow", "5")
    expect(progressbar).toHaveAttribute("aria-valuetext", "5 из 7: Исполнение")

    const list = container.querySelector("ol")
    expect(list).not.toBeNull()
    expect(list).not.toHaveAttribute("role")
    expect(list?.contains(progressbar)).toBe(false)
    unmount()
  })
})
