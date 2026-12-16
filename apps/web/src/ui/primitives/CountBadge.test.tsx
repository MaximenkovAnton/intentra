import { render } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import { CountBadge } from "./CountBadge"

describe("CountBadge", () => {
  it("renders the count and caps it at 99+", () => {
    const { container, rerender } = render(<CountBadge count={4} />)
    expect(container.querySelector(".p-count-badge")).toHaveTextContent("4")

    rerender(<CountBadge count={99} />)
    expect(container.querySelector(".p-count-badge")).toHaveTextContent("99")

    rerender(<CountBadge count={120} />)
    expect(container.querySelector(".p-count-badge")).toHaveTextContent("99+")
  })

  it("renders nothing at zero", () => {
    const { container } = render(<CountBadge count={0} />)
    expect(container.querySelector(".p-count-badge")).toBeNull()
  })
})
