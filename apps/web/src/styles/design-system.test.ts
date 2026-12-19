import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { describe, expect, it } from "vitest"

const readCss = (name: string): string =>
  readFileSync(resolve(process.cwd(), `src/styles/${name}`), "utf8")

const primitives = readCss("primitives.css")
const shell = readCss("shell.css")
const screens = readCss("screens.css")
const app = readCss("app.css")
const publicCss = readCss("public.css")

const bodyOf = (source: string, opening: string): string => {
  const start = source.indexOf(opening)
  if (start === -1) return ""
  const open = source.indexOf("{", start)
  let depth = 0
  for (let index = open; index < source.length; index += 1) {
    if (source[index] === "{") depth += 1
    if (source[index] !== "}") continue
    depth -= 1
    if (depth === 0) return source.slice(open + 1, index)
  }
  return ""
}

describe("design system regressions from the UX audit", () => {
  it("keeps focus rings on menu items and never removes them", () => {
    expect(primitives).not.toContain("outline: none")
    expect(bodyOf(primitives, ".p-menu__item:focus-visible {")).toContain(
      "outline: 2px solid var(--color-focus)",
    )
    expect(bodyOf(primitives, ".p-priority-menu__item:focus-visible {")).toContain(
      "outline: 2px solid var(--color-focus)",
    )
  })

  it("applies the segmented and priority component tokens", () => {
    const segmented = bodyOf(primitives, ".p-segmented {")
    expect(segmented).toContain("gap: calc(var(--space-2) + 1px)")
    expect(segmented).toContain("padding: 3px")
    expect(segmented).toContain("border-radius: var(--radius-sm)")

    const segment = bodyOf(primitives, ".p-segmented__item {")
    expect(segment).toContain("border-radius: var(--radius-xs)")

    const active = bodyOf(primitives, '.p-segmented__item[aria-pressed="true"] {')
    expect(active).toContain("background: var(--color-surface)")
    expect(active).toContain("box-shadow: 0 0 0 1px var(--color-border-strong)")

    const chip = bodyOf(primitives, ".p-priority-chip {")
    expect(chip).toContain("gap: var(--space-1)")
    expect(chip).toContain("padding-inline: var(--space-2)")
    expect(chip).toContain("border-radius: var(--radius-sm)")
    expect(chip).toContain("font-weight: var(--font-label-weight)")

    const menu = bodyOf(primitives, ".p-priority-menu {")
    expect(menu).toContain("inline-size: 280px")
    expect(menu).toContain("border-radius: var(--radius-md)")
    expect(menu).toContain("background: var(--color-surface)")

    const item = bodyOf(primitives, ".p-priority-menu__item {")
    expect(item).toContain("min-block-size: 40px")
    expect(item).toContain("border-radius: var(--radius-sm)")
  })

  it("puts the shared layers on the contract stack tokens", () => {
    for (const source of [primitives, shell, app, publicCss]) {
      expect(source).not.toMatch(/z-index:\s*\d/)
    }
    expect(bodyOf(primitives, ".p-dialog__overlay {")).toContain("z-index: var(--layer-scrim)")
    expect(bodyOf(primitives, ".p-dialog__content {")).toContain("z-index: var(--layer-dialog)")
    expect(bodyOf(primitives, ".p-sheet .p-dialog__content {")).toContain(
      "z-index: var(--layer-sheet)",
    )
    expect(bodyOf(primitives, ".p-panel {")).toContain("z-index: var(--layer-panel)")
    expect(bodyOf(primitives, ".p-toasts {")).toContain("z-index: var(--layer-toast)")
    expect(bodyOf(primitives, ".p-sticky-action {")).toContain("z-index: var(--layer-sticky)")
    expect(bodyOf(primitives, ".p-priority-menu {")).toContain("z-index: var(--layer-popover)")
    expect(bodyOf(primitives, ".p-popover {")).toContain("z-index: var(--layer-popover)")
    expect(bodyOf(primitives, ".p-tooltip {")).toContain("z-index: var(--layer-tooltip)")
    expect(bodyOf(shell, ".p-palette-surface {")).toContain("z-index: var(--layer-palette)")
    expect(bodyOf(shell, ".p-topbar {")).toContain("z-index: var(--layer-sticky)")
    expect(bodyOf(shell, ".p-shell__bottom {")).toContain("z-index: var(--layer-sticky)")
    expect(bodyOf(publicCss, ".p-public__header {")).toContain("z-index: var(--layer-sticky)")
  })

  it("keeps sheet placement and width on the contract breakpoints", () => {
    expect(primitives).toContain("@media (min-width: 1200px)")
    const side = bodyOf(primitives, ".p-sheet--side .p-dialog__content {")
    expect(side).toContain("inline-size: min(var(--sheet-side-width), 100vw)")
    expect(side).toContain("border-radius: 0")
  })

  it("applies one gutter on the page container", () => {
    expect(bodyOf(shell, ".p-shell__main {")).not.toContain("padding")
    expect(bodyOf(screens, ".p-screen {")).toContain(
      "padding: var(--space-4) var(--page-gutter-mobile)",
    )
    expect(bodyOf(screens, ".p-intent-shell {")).toContain(
      "padding: var(--space-4) var(--page-gutter-mobile)",
    )
    expect(bodyOf(app, ".page {")).toContain("padding: var(--space-4) var(--page-gutter-mobile)")
  })

  it("uses the logo tokens in the shell and public header", () => {
    expect(shell).toContain("block-size: var(--logo-lockup-height)")
    expect(shell).toContain("inline-size: var(--logo-lockup-width)")
    expect(shell).toContain("font-size: var(--logo-mark-size)")
    expect(shell).toContain("font-size: var(--logo-mark-size-sm)")
    expect(publicCss).toContain("block-size: var(--logo-lockup-height-sm)")
    expect(publicCss).toContain("inline-size: var(--logo-lockup-width-sm)")
  })

  it("shows phone table captions and lets sheet segmented labels wrap on desktop", () => {
    const cell = bodyOf(primitives, ".p-table td::before {")
    expect(cell).toContain("content: attr(data-label)")
    expect(cell).toContain("color: var(--color-text-muted)")
    const segmented = bodyOf(primitives, ".p-sheet .p-segmented {")
    expect(segmented).toContain("flex-wrap: wrap")
    expect(segmented).toContain("overflow-x: visible")
  })

  it("keeps the settings nav target at the touch minimum", () => {
    expect(bodyOf(screens, ".p-settings-nav__item {")).toContain(
      "min-block-size: var(--touch-target)",
    )
  })
})
