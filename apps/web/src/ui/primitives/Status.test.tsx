import { render } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import { Badge } from "./Badge"
import type { BadgeTone } from "./Badge"
import { StatusDot } from "./StatusDot"

const tones: BadgeTone[] = ["neutral", "success", "danger", "warning", "info", "memory"]

describe("Status", () => {
  it("maps six tones and never carries status by colour alone", () => {
    for (const tone of tones) {
      const { container, unmount } = render(<Badge tone={tone}>{tone}</Badge>)
      const badge = container.querySelector(".p-badge")
      expect(badge).not.toBeNull()
      expect(badge).toHaveClass("p-badge", `p-badge--${tone}`)
      expect(badge).toHaveTextContent(tone)
      unmount()
    }

    const { container } = render(<StatusDot tone="success" label="Онлайн" />)
    const dot = container.querySelector(".p-dot")
    expect(dot).not.toBeNull()
    expect(dot).toHaveClass("p-dot--success")
    expect(dot).toHaveAttribute("aria-hidden", "true")

    const label = container.querySelector(".p-visually-hidden")
    expect(label).not.toBeNull()
    expect(label).toHaveClass("p-visually-hidden")
    expect(label).toHaveTextContent("Онлайн")
  })
})
