import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { render } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import { Logo } from "./Logo"
import { Orb } from "./Orb"

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8")

const orbColorTokens = (source: string): string[] =>
  Array.from(new Set(Array.from(source.matchAll(/--color-[a-z-]+/g), (match) => match[0]))).sort()

describe("brand", () => {
  it("renders the monochrome mark and the token-built orb", () => {
    const favicon = read("public/favicon.svg")
    expect(favicon).toContain("<svg")
    expect(favicon).toContain("0 0 24 24")
    expect(favicon).toContain("currentColor")
    expect(favicon).not.toMatch(/#[0-9a-fA-F]{3,8}/)
    expect(favicon).not.toContain("<image")
    expect(favicon).not.toContain("data:image")

    const { container: logoContainer, unmount } = render(<Logo />)
    const mark = logoContainer.querySelector("svg")
    expect(mark).not.toBeNull()
    expect(mark).toHaveAttribute("viewBox", "0 0 24 24")
    expect(mark).toHaveAttribute("stroke", "currentColor")
    expect(mark).toHaveAttribute("aria-hidden", "true")
    expect(mark?.outerHTML).not.toMatch(/#[0-9a-fA-F]{3,8}/)
    expect(mark?.outerHTML).not.toContain("<image")
    expect(read("src/ui/brand/Logo.tsx")).not.toMatch(/#[0-9a-fA-F]{3,8}/)
    unmount()

    expect(orbColorTokens(read("src/ui/brand/Orb.tsx"))).toEqual([
      "--color-accent",
      "--color-accent-strong",
      "--color-orb-highlight",
    ])

    const { container: orbContainer } = render(<Orb />)
    const orb = orbContainer.firstElementChild
    expect(orb?.tagName).toBe("SPAN")
    expect(orb).toHaveClass("p-orb")
    expect(orb).toHaveAttribute("aria-hidden", "true")
    expect(orb?.tagName).not.toBe("BUTTON")
    expect(orb?.tagName).not.toBe("A")
    expect(orb).not.toHaveAttribute("role")
    expect(orb).not.toHaveAttribute("tabindex")
    expect(orb?.getAttribute("href")).toBeNull()
    expect(orb?.getAttribute("style")).toContain("var(--color-accent)")
    expect(orb?.getAttribute("style")).toContain("var(--color-accent-strong)")
    expect(orb?.getAttribute("style")).toContain("var(--color-orb-highlight)")
  })
})
