import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { describe, expect, it, vi } from "vitest"
import { BackRow } from "./BackRow"

const primitivesCss = readFileSync(resolve(process.cwd(), "src/styles/primitives.css"), "utf8")
const ruleBody = (selector: string): string => {
  const start = primitivesCss.indexOf(selector)
  return primitivesCss.slice(start, primitivesCss.indexOf("}", start))
}

describe("BackRow", () => {
  it("renders a named back button", async () => {
    const user = userEvent.setup()
    const onBack = vi.fn()
    render(
      <BackRow
        backLabel="Назад"
        title="Альфа"
        onBack={onBack}
        actions={<button type="button">Ещё</button>}
      />,
    )

    const back = screen.getByRole("button", { name: "Назад" })
    expect(back).toHaveClass("p-back-row__back")
    await user.click(back)
    expect(onBack).toHaveBeenCalledTimes(1)

    expect(screen.getByText("Альфа")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Ещё" })).toBeInTheDocument()

    const row = document.querySelector(".p-back-row")
    expect(row).not.toBeNull()
    expect(ruleBody(".p-back-row {")).toContain("min-block-size: var(--back-row-height)")
    expect(ruleBody(".p-back-row__back {")).toContain("inline-size: var(--touch-target)")
    expect(ruleBody(".p-back-row__back {")).toContain("block-size: var(--touch-target)")
  })
})
