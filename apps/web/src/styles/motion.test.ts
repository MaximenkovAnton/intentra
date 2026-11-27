import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { describe, expect, it } from "vitest"

const baseCss = readFileSync(resolve(process.cwd(), "src/styles/base.css"), "utf8")

describe("base.css", () => {
  it("removes motion and keeps a forced-colors focus ring", () => {
    expect(baseCss).toContain("@media (prefers-reduced-motion: reduce)")
    expect(baseCss).toContain("0.001ms")
    expect(baseCss).toContain("animation: none")
    expect(baseCss).toContain("@media (forced-colors: active)")
    expect(baseCss).toContain("2px solid CanvasText")
    expect(baseCss).toContain("outline: 2px solid var(--color-focus)")
    expect(baseCss).toContain("outline-offset: 2px")
  })
})
