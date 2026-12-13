import { render, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"
import { ProjectFilter } from "./ProjectFilter"

describe("ProjectFilter", () => {
  it("renders the all chip first and marks the current project with aria-pressed", async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(
      <ProjectFilter
        label="Проекты"
        allLabel="Все"
        options={["alpha", "beta"]}
        value="alpha"
        onChange={onChange}
      />,
    )

    const group = screen.getByRole("group", { name: "Проекты" })
    const chips = within(group).getAllByRole("button")
    expect(chips.map((chip) => chip.textContent)).toEqual(["Все", "alpha", "beta"])
    const [allChip, alphaChip, betaChip] = chips
    if (allChip === undefined || alphaChip === undefined || betaChip === undefined) {
      throw new Error("missing project filter chips")
    }
    expect(allChip).toHaveAttribute("aria-pressed", "false")
    expect(alphaChip).toHaveAttribute("aria-pressed", "true")
    expect(betaChip).toHaveAttribute("aria-pressed", "false")

    await user.click(allChip)
    expect(onChange).toHaveBeenCalledWith("all")
    await user.click(betaChip)
    expect(onChange).toHaveBeenCalledWith("beta")
  })
})
