import { render } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import { PriorityIcon } from "./PriorityIcon"
import type { PriorityLevel } from "./PriorityIcon"

const LEVELS: PriorityLevel[] = ["urgent", "high", "normal", "low"]

describe("PriorityIcon", () => {
  it("draws the four glyphs at 16 px with a 2 px stroke", () => {
    const { container } = render(
      <div>
        {LEVELS.map((level) => (
          <PriorityIcon key={level} level={level} />
        ))}
      </div>,
    )

    const glyphs = Array.from(container.querySelectorAll("svg"))
    expect(glyphs).toHaveLength(4)
    expect(glyphs.map((glyph) => glyph.getAttribute("data-priority"))).toEqual(LEVELS)

    for (const glyph of glyphs) {
      expect(glyph).toHaveAttribute("width", "16")
      expect(glyph).toHaveAttribute("height", "16")
      expect(glyph).toHaveAttribute("stroke-width", "2")
      expect(glyph).toHaveAttribute("stroke-linecap", "round")
      expect(glyph).toHaveAttribute("aria-hidden", "true")
    }

    expect(glyphs[0]?.querySelectorAll("path")).toHaveLength(2)
    expect(glyphs[1]?.querySelectorAll("path")).toHaveLength(1)
    expect(glyphs[2]?.querySelectorAll("path")).toHaveLength(2)
    expect(glyphs[3]?.querySelectorAll("path")).toHaveLength(1)
  })
})
