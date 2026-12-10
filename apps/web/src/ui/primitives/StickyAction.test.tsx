import { render, screen } from "@testing-library/react"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { describe, expect, it } from "vitest"
import { StickyAction } from "./StickyAction"

const primitivesCss = readFileSync(resolve(process.cwd(), "src/styles/primitives.css"), "utf8")

const ruleBody = (selector: string): string => {
  const start = primitivesCss.indexOf(selector)
  return primitivesCss.slice(start, primitivesCss.indexOf("}", start))
}

describe("StickyAction", () => {
  it("renders the primary action as a button", () => {
    render(<StickyAction label="Создать" onClick={() => undefined} />)

    const zone = document.querySelector(".p-sticky-action")
    expect(zone).not.toBeNull()
    const action = screen.getByRole("button", { name: "Создать" })
    expect(zone).toContainElement(action)
    expect(action).toHaveAttribute("type", "button")

    const rule = ruleBody(".p-sticky-action {")
    expect(rule).toContain("position: fixed")
    expect(rule).toContain("min-block-size: var(--sticky-action-height)")
    expect(rule).toContain("env(safe-area-inset-bottom")
    expect(rule).toContain("var(--keyboard-inset")
  })
})
