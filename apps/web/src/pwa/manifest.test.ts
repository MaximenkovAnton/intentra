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
    expect(manifest.start_url).toBe("/overview")
    expect(manifest.scope).toBe("/")
    expect(manifest.display).toBe("standalone")
    expect(manifest.lang).toBe("ru")
    expect(manifest.theme_color).toBe("#05070A")
    expect(manifest.background_color).toBe("#05070A")
    expect(manifest.icons).toHaveLength(3)
    expect(manifest.icons.map((icon) => icon.src)).toEqual([
      "/icons/intentra-192.png",
      "/icons/intentra-512.png",
      "/icons/intentra-512.png",
    ])
    expect(manifest.icons.map((icon) => icon.type)).toEqual([
      "image/png",
      "image/png",
      "image/png",
    ])
    expect(manifest.icons.map((icon) => icon.purpose)).toEqual(["any", "any", "maskable"])
    expect(manifest.icons.map((icon) => icon.sizes)).toEqual([
      "192x192",
      "512x512",
      "512x512",
    ])
    expect(html).toContain('rel="manifest"')
    expect(html).toContain('href="/manifest.webmanifest"')
    expect(html).toContain('href="/favicon.svg?v=2"')
    expect(html).toContain('href="/favicon-32.png?v=2"')
    expect(html).toContain('href="/favicon-24.png?v=2"')
    expect(html).toContain('href="/favicon-16.png?v=2"')
    expect(html).toContain('href="/apple-touch-icon.png?v=2"')
    expect(html).toContain('name="theme-color"')
    expect(html).toContain('content="#05070A"')
  })
})
