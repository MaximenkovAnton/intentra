import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { describe, expect, it } from "vitest"

const read = (path: string): string => readFileSync(resolve(process.cwd(), path), "utf8")

type IconRecord = {
  src: string
  sizes: string
  type: string
  purpose: string
}

type Manifest = {
  name: string
  short_name: string
  start_url: string
  scope: string
  display: string
  lang: string
  theme_color: string
  background_color: string
  icons: IconRecord[]
}

describe("web app manifest", () => {
  it("declares the installable manifest and links it from index.html", () => {
    const manifest = JSON.parse(read("public/manifest.webmanifest")) as Manifest
    const html = read("index.html")

    expect(manifest.name).toBe("Intentra")
    expect(manifest.short_name).toBe("Intentra")
    expect(manifest.start_url).toBe("/today")
    expect(manifest.scope).toBe("/")
    expect(manifest.display).toBe("standalone")
    expect(manifest.lang).toBe("ru")
    expect(manifest.theme_color).toBe("#05070A")
    expect(manifest.background_color).toBe("#05070A")
    expect(manifest.icons).toHaveLength(2)
    expect(manifest.icons.map((icon) => icon.src)).toEqual([
      "/icons/pulse-icon.svg",
      "/icons/pulse-icon.svg",
    ])
    expect(manifest.icons.map((icon) => icon.purpose)).toEqual(["any", "maskable"])
    for (const icon of manifest.icons) expect(icon.sizes).toBe("any")
    expect(html).toContain('rel="manifest"')
    expect(html).toContain('href="/manifest.webmanifest"')
    expect(html).toContain('name="theme-color"')
    expect(html).toContain('content="#05070A"')
  })
})
