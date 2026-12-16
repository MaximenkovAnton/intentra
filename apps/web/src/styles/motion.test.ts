import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { describe, expect, it } from "vitest"

const baseCss = readFileSync(resolve(process.cwd(), "src/styles/base.css"), "utf8")
const primitivesCss = readFileSync(resolve(process.cwd(), "src/styles/primitives.css"), "utf8")

describe("base.css", () => {
  it("removes motion and keeps a forced-colors focus ring", () => {
    expect(baseCss).toContain("@media (prefers-reduced-motion: reduce)")
    expect(baseCss).toContain("0.001ms")
    expect(baseCss).toContain("--duration-route: 0.001ms")
    expect(baseCss).toContain("animation: none")
    expect(baseCss).toContain("@media (forced-colors: active)")
    expect(baseCss).toContain("2px solid CanvasText")
    expect(baseCss).toContain("outline: 2px solid var(--color-focus)")
    expect(baseCss).toContain("outline-offset: 2px")
    expect(baseCss).toContain(".p-progress,\n  .p-skeleton")
    expect(baseCss).toContain("border-color: CanvasText")
  })

  it("animates routes, overlays and panels from the motion tokens", () => {
    for (const selector of [
      ".p-route",
      ".p-dialog__overlay[data-state=\"open\"]",
      ".p-dialog__content[data-state=\"open\"]",
      ".p-sheet--bottom .p-dialog__content[data-state=\"open\"]",
      ".p-sheet--side .p-dialog__content[data-state=\"open\"]",
      ".p-palette-surface[data-state=\"open\"]",
      ".p-panel[data-state=\"open\"]",
      ".p-toast",
      ".p-toast[data-state=\"closed\"]",
    ]) {
      expect(primitivesCss, selector).toContain(selector)
    }
    expect(primitivesCss).toContain("@keyframes p-route-in")
    expect(primitivesCss).toContain("@keyframes p-panel-in-right")
    expect(primitivesCss).toContain("@keyframes p-panel-in-bottom")
    expect(primitivesCss).toContain("@keyframes p-toast-out")
    expect(primitivesCss).toContain("var(--duration-route)")
    expect(primitivesCss).toMatch(
      /\.p-route\s*\{[^}]*position:\s*relative[^}]*animation:\s*p-route-in/s,
    )
    expect(primitivesCss).toMatch(
      /@keyframes p-route-in\s*\{[^}]*from\s*\{[^}]*inset-block-start:\s*4px/s,
    )
    expect(primitivesCss).not.toMatch(/@keyframes p-route-in\s*\{[^}]*transform/s)
  })
})
