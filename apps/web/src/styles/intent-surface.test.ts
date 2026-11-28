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
  it("keeps the mobile sticky action above the fixed bottom bar and flush on desktop", () => {
    const base = blockOf(screens, ".p-intent-sticky {")
    expect(base).toContain("inset-block-end: 0")

    const stickyBlocks = mediaBlocks(screens).filter((block) => block.body.includes(".p-intent-sticky"))
    expect(stickyBlocks.map((block) => block.header)).toEqual(["(max-width: 767px)"])
    expect(stickyBlocks[0]?.body).toContain(
      "inset-block-end: calc(var(--bottom-bar-height) + env(safe-area-inset-bottom))",
    )
  })
})
