import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { render } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import { BrandLockup, Logo } from "./Logo"
import { Orb } from "./Orb"

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8")

const pngSize = (path: string): { width: number; height: number } => {
  const buffer = readFileSync(resolve(process.cwd(), path))
  expect(buffer.subarray(1, 4).toString("latin1"), `${path} is a PNG`).toBe("PNG")
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) }
}

const orbColorTokens = (source: string): string[] =>
  Array.from(new Set(Array.from(source.matchAll(/--color-[a-z-]+/g), (match) => match[0]))).sort()

describe("brand", () => {
  it("ships the mark cut from the source sheet as the favicon and PWA icon", () => {
    const favicon = read("public/favicon.svg")
    expect(favicon).toContain("<svg")
    expect(favicon).toContain('viewBox="0 0 32 32"')
    expect(favicon).toContain("prefers-color-scheme: dark")
    expect(favicon).toContain("data:image/png;base64,")

    expect(pngSize("public/favicon-16.png")).toEqual({ width: 16, height: 16 })
    expect(pngSize("public/favicon-24.png")).toEqual({ width: 24, height: 24 })
    expect(pngSize("public/favicon-32.png")).toEqual({ width: 32, height: 32 })
    expect(pngSize("public/apple-touch-icon.png")).toEqual({ width: 180, height: 180 })
    expect(pngSize("public/icons/intentra-192.png")).toEqual({ width: 192, height: 192 })
    expect(pngSize("public/icons/intentra-512.png")).toEqual({ width: 512, height: 512 })
  })

  it("renders the light and dark lockups and marks as theme-aware images", () => {
    expect(pngSize("public/brand/intentra-lockup-light.png")).toEqual({ width: 428, height: 108 })
    expect(pngSize("public/brand/intentra-lockup-dark.png")).toEqual({ width: 428, height: 108 })
    expect(pngSize("public/brand/intentra-mark-light.png")).toEqual({ width: 256, height: 256 })
    expect(pngSize("public/brand/intentra-mark-dark.png")).toEqual({ width: 256, height: 256 })

    const { container: logoContainer } = render(<Logo />)
    const mark = logoContainer.querySelector(".p-brand-mark")
    expect(mark).not.toBeNull()
    const marks = Array.from(mark?.querySelectorAll("img") ?? [])
    expect(marks.map((image) => image.getAttribute("src"))).toEqual([
      "/brand/intentra-mark-light.png",
      "/brand/intentra-mark-dark.png",
    ])
    for (const image of marks) {
      expect(image).toHaveAttribute("alt", "")
      expect(image).toHaveAttribute("aria-hidden", "true")
    }

    const { container: lockupContainer } = render(<BrandLockup />)
    const lockups = Array.from(lockupContainer.querySelectorAll("img"))
    expect(lockups.map((image) => image.getAttribute("src"))).toEqual([
      "/brand/intentra-lockup-light.png",
      "/brand/intentra-lockup-dark.png",
    ])
    for (const image of lockups) {
      expect(image).toHaveAttribute("width", "428")
      expect(image).toHaveAttribute("height", "108")
      expect(image).toHaveAttribute("aria-hidden", "true")
    }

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
