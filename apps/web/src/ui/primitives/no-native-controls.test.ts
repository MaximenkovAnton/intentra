import { readFileSync, readdirSync } from "node:fs"
import { join, relative } from "node:path"
import { describe, expect, it } from "vitest"

const ROOT = join(process.cwd(), "src")
const ALLOW_LIST = ["src/components/ThemeToggle.tsx", "src/components/LanguageSwitcher.tsx"]
const NATIVE = /<select\b|type="checkbox"|type="date"/g

const sources = (directory: string): string[] =>
  readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name)
    if (entry.isDirectory()) return sources(path)
    if (!entry.name.endsWith(".tsx") || entry.name.includes(".test.")) return []
    return [relative(process.cwd(), path)]
  })

const violations = (): string[] =>
  sources(ROOT)
    .filter((file) => !ALLOW_LIST.includes(file))
    .flatMap((file) => {
      const matches = readFileSync(join(process.cwd(), file), "utf8").match(NATIVE) ?? []
      return matches.map((match) => `${file}: ${match}`)
    })

describe("native controls", () => {
  it("renders no native select, checkbox or date control outside the public entry", () => {
    expect(violations()).toEqual([])
    expect(ALLOW_LIST).toEqual([
      "src/components/ThemeToggle.tsx",
      "src/components/LanguageSwitcher.tsx",
    ])
    for (const file of ALLOW_LIST) {
      expect(readFileSync(join(process.cwd(), file), "utf8")).toContain("<select")
    }
  })
})
