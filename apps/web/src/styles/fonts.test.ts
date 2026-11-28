import { createHash } from "node:crypto"
import { existsSync, readFileSync, statSync } from "node:fs"
import { resolve } from "node:path"
import { describe, expect, it } from "vitest"

const webRoot = process.cwd()
const fontsDir = resolve(webRoot, "public/fonts")
const fontsCss = readFileSync(resolve(webRoot, "src/styles/fonts.css"), "utf8")
const indexHtml = readFileSync(resolve(webRoot, "index.html"), "utf8")

const fontFiles = [
  "inter-latin.woff2",
  "inter-cyrillic.woff2",
  "jetbrains-mono-latin.woff2",
  "jetbrains-mono-cyrillic.woff2",
]

const sha256 = (file: string): string => createHash("sha256").update(readFileSync(file)).digest("hex")

describe("fonts", () => {
  it("self-hosts Inter and JetBrains Mono variable woff2", () => {
    expect(fontFiles).toHaveLength(4)
    let totalBytes = 0
    for (const file of fontFiles) {
      const path = resolve(fontsDir, file)
      expect(existsSync(path), file).toBe(true)
      const bytes = readFileSync(path)
      expect(bytes.subarray(0, 4).toString("ascii"), `${file} signature`).toBe("wOF2")
      totalBytes += statSync(path).size
    }
    expect(totalBytes).toBeLessThanOrEqual(184320)

    const fontFaceCount = fontsCss.match(/@font-face\s*\{/g)?.length ?? 0
    expect(fontFaceCount).toBe(4)
    expect(fontsCss).toContain('font-family: "Inter"')
    expect(fontsCss).toContain('font-family: "JetBrains Mono"')
    expect(fontsCss.match(/font-weight: 400 700/g)?.length).toBe(2)
    expect(fontsCss.match(/font-weight: 400 600/g)?.length).toBe(2)
    expect(fontsCss.match(/font-display: swap/g)?.length).toBe(4)
    expect(fontsCss.match(/unicode-range:/g)?.length).toBe(4)
    expect(fontsCss.match(/src: url\("\/fonts\/[a-z-]+\.woff2"\) format\("woff2"\)/g)?.length).toBe(4)
    expect(fontsCss).not.toContain("fonts.gstatic.com")
    expect(fontsCss).not.toContain("https://")
    expect(indexHtml).not.toContain("fonts.gstatic.com")
    expect(indexHtml).toContain('href="/fonts/inter-latin.woff2"')
    expect(indexHtml).toContain('href="/fonts/jetbrains-mono-latin.woff2"')

    expect(existsSync(resolve(fontsDir, "OFL-Inter.txt"))).toBe(true)
    expect(existsSync(resolve(fontsDir, "OFL-JetBrainsMono.txt"))).toBe(true)
    const provenance = readFileSync(resolve(fontsDir, "PROVENANCE.md"), "utf8")
    expect(provenance).toContain("OFL")
    for (const file of fontFiles) {
      expect(provenance, file).toContain(sha256(resolve(fontsDir, file)))
    }
  })
})
