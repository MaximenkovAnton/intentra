import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { describe, expect, it } from "vitest"
import { buildWorker, PRECACHE_BUDGET } from "./build-sw.mjs"

const source = () => readFileSync(resolve(process.cwd(), "public/sw.js"), "utf8")

const manifest = {
  "index.html": {
    file: "assets/index-abc123.js",
    css: ["assets/index-def456.css"],
  },
  "src/pages/TodayPage.tsx": {
    file: "assets/today-ghi789.js",
    assets: ["assets/logo-xyz.svg"],
  },
}

const smallSizes = () => 1

describe("service worker build", () => {
  it("injects the manifest assets and build id into dist/sw.js", () => {
    const built = buildWorker({ source: source(), manifest, sizes: smallSizes })

    expect(built.buildId).toMatch(/^[0-9a-f]{12}$/)
    expect(built.source).not.toContain("__PRECACHE__")
    expect(built.source).not.toContain("__BUILD_ID__")
    for (const url of [
      "/assets/index-abc123.js",
      "/assets/index-def456.css",
      "/assets/today-ghi789.js",
      "/assets/logo-xyz.svg",
      "/index.html",
      "/offline.html",
      "/manifest.webmanifest",
      "/favicon.svg",
      "/icons/intentra-512.png",
      "/fonts/inter-latin.woff2",
      "/fonts/inter-cyrillic.woff2",
      "/fonts/jetbrains-mono-latin.woff2",
      "/fonts/jetbrains-mono-cyrillic.woff2",
    ]) {
      expect(built.precache).toContain(url)
    }
    expect(built.source).toContain(JSON.stringify(built.buildId))
  })

  it("fails the build when the precache exceeds the budget", () => {
    expect(() =>
      buildWorker({ source: source(), manifest, sizes: () => PRECACHE_BUDGET }),
    ).toThrow(/precache exceeds/)
  })

  it("keeps the push and notificationclick listeners in the generated worker", () => {
    const built = buildWorker({ source: source(), manifest, sizes: smallSizes })
    expect(built.source).toContain('self.addEventListener("push"')
    expect(built.source).toContain('self.addEventListener("notificationclick"')
    expect(built.source).toContain("showNotification")
    expect(built.source).toContain("clients.openWindow")
  })
})
