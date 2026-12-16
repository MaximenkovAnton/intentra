import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { describe, expect, it, vi } from "vitest"
import { ProjectChip } from "./ProjectChip"

const primitivesCss = readFileSync(resolve(process.cwd(), "src/styles/primitives.css"), "utf8")
const ruleBody = (selector: string): string => {
  const start = primitivesCss.indexOf(selector)
  return primitivesCss.slice(start, primitivesCss.indexOf("}", start))
}

describe("ProjectChip", () => {
  it("renders the key and the selected state", async () => {
    const user = userEvent.setup()
    const onSelect = vi.fn()
    render(
      <>
        <ProjectChip projectKey="alpha" />
        <ProjectChip projectKey="beta" selected onSelect={onSelect} />
      </>,
    )

    const plain = screen.getByText("alpha")
    const selected = screen.getByRole("button", { name: "beta" })
    expect(plain.tagName).toBe("SPAN")
    expect(plain).toHaveClass("p-project-chip--static")
    expect(selected).toHaveAttribute("aria-pressed", "true")
    expect(selected).toHaveClass("p-project-chip--selected")

    await user.click(selected)
    expect(onSelect).toHaveBeenCalledTimes(1)

    const base = ruleBody(".p-project-chip {")
    expect(base).toContain("background: var(--color-surface-muted)")
    expect(base).toContain("border: 1px solid var(--color-border)")
    expect(base).toContain("border-radius: var(--radius-full)")
    const selectedRule = ruleBody(".p-project-chip--selected {")
    expect(selectedRule).toContain("border-color: var(--color-accent-strong)")
    expect(selectedRule).toContain("color-mix(")
    expect(selectedRule).toContain("8%")
  })
})
