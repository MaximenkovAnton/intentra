import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { describe, expect, it } from "vitest"

const screens = readFileSync(resolve(process.cwd(), "src/styles/screens.css"), "utf8")

const blockOf = (source: string, opening: string): string => {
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

const mediaBlocks = (source: string): { header: string; body: string }[] => {
  const blocks: { header: string; body: string }[] = []
  let index = source.indexOf("@media")
  while (index !== -1) {
    const brace = source.indexOf("{", index)
    const header = source.slice(index + "@media".length, brace).trim()
    const body = blockOf(source.slice(index), `@media ${header}`)
    blocks.push({ header, body })
    index = source.indexOf("@media", brace)
  }
  return blocks
}

describe("intent surface styles", () => {
  it("stacks the layout by DOM order below 1200px and splits it into a grid from 1200px", () => {
    expect(blockOf(screens, ".p-intent-layout {")).toContain("flex-direction: column")

    const grids = mediaBlocks(screens).filter((block) => block.body.includes(".p-intent-layout"))
    expect(grids.map((block) => block.header)).toEqual(["(min-width: 1200px)"])
    expect(grids[0]?.body).toContain("grid-template-columns: minmax(0, 1fr) 320px")
    expect(grids[0]?.body).toContain(".p-intent-timeline")
    expect(grids[0]?.body).not.toContain(".p-intent-composer-slot")
  })

  it("keeps the discussion messages scrolling above a full-width composer inside the card", () => {
    expect(blockOf(screens, ".p-intent-messages {")).toContain("overflow-y: auto")
    expect(blockOf(screens, ".p-intent-conversation__composer {")).toContain("inline-size: 100%")
    const composer = blockOf(screens, ".p-intent-composer {")
    expect(composer).toContain("inline-size: 100%")
    expect(composer).toContain("align-items: stretch")
    expect(blockOf(screens, ".p-intent-composer__footer {")).toContain("justify-content: space-between")
  })

  it("keeps the Сейчас aside a stretched column and sticks it only from 1200px without CSS order", () => {
    const base = blockOf(screens, ".p-intent-now {")
    expect(base).toContain("flex-direction: column")
    expect(base).toContain("align-items: stretch")
    expect(base).not.toMatch(/\border:/)
    expect(base).not.toContain("position: sticky")

    const sticky = mediaBlocks(screens).filter((block) => block.body.includes(".p-intent-now"))
    expect(sticky.map((block) => block.header)).toEqual(["(min-width: 1200px)"])
    expect(sticky[0]?.body).toContain("position: sticky")
    expect(sticky[0]?.body).not.toMatch(/\border:/)
  })

  it("drops the retired tab, sticky-action and tab-page selectors", () => {
    for (const selector of [
      ".p-intent-tabs",
      ".p-intent-tab {",
      ".p-intent-tab-surface",
      ".p-intent-sticky",
      ".p-intent-overview",
      ".p-intent-now__stage",
      ".p-intent-now__clock",
      ".p-screen__grid",
      ".p-intent-escalations",
      ".p-escalation",
      ".p-acceptance__source",
      ".p-intent-task-header__meta",
    ]) {
      expect(screens.includes(selector), selector).toBe(false)
    }
  })
})
