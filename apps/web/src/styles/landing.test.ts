import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { describe, expect, it } from "vitest"

const landingCss = readFileSync(resolve(process.cwd(), "src/styles/landing.css"), "utf8")

describe("landing.css", () => {
  it("keeps the landing editorial without neon or decorative gradients", () => {
    expect(landingCss.match(/linear-gradient/g) ?? []).toHaveLength(0)
    expect((landingCss.match(/radial-gradient/g) ?? []).length).toBeLessThanOrEqual(1)
    expect(landingCss).not.toMatch(/text-shadow/)
    expect(landingCss).not.toMatch(/drop-shadow\(/)
    expect(landingCss).not.toMatch(/#[0-9a-fA-F]{3,8}|\brgba?\(|\bhsla?\(/)
    for (const token of [
      "--font-display-size",
      "--font-display-weight",
      "--font-display-line",
      "--font-display-tracking",
      "--font-h1-size",
      "--font-h2-size",
      "--font-body-size",
    ]) {
      expect(landingCss, token).toContain(`var(${token})`)
    }
    for (const token of [
      "--font-hero-size",
      "--font-section-size",
      "--font-lede-size",
    ]) {
      expect(landingCss, token).not.toContain(`var(${token})`)
    }
  })
})
