import { readFileSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { describe, expect, it } from "vitest"

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..")
const nginxConf = readFileSync(join(repoRoot, "infra/compose/nginx.conf"), "utf8")

const csp = /Content-Security-Policy "([^"]+)"/.exec(nginxConf)?.[1] ?? ""

const cspDirective = (name: string): string => {
  const match = new RegExp(`(?:^|;\\s*)${name}\\s+([^;]+)`).exec(csp)
  return match?.[1]?.trim() ?? ""
}

const cacheControlMap = /map \$uri \$cache_control \{([\s\S]*?)\n {2}\}/.exec(nginxConf)?.[1] ?? ""

const exactCacheControl = new Map<string, string>()
const routeCacheControl: Array<{ pattern: RegExp; value: string }> = []

for (const line of cacheControlMap.split("\n")) {
  const trimmed = line.trim()
  const exact = /^(\/\S*) "([^"]*)";$/.exec(trimmed)
  if (exact !== null) {
    exactCacheControl.set(exact[1] ?? "", exact[2] ?? "")
    continue
  }
  const route = /^~(\S+) "([^"]*)";$/.exec(trimmed)
  if (route !== null) {
    routeCacheControl.push({ pattern: new RegExp(route[1] ?? ""), value: route[2] ?? "" })
  }
}

const cacheControlFor = (uri: string): string => {
  const exact = exactCacheControl.get(uri)
  if (exact !== undefined) return exact
  return routeCacheControl.find(({ pattern }) => pattern.test(uri))?.value ?? ""
}

describe("deployed CSP", () => {
  it("keeps script-src hash-pinned and pins the other directives", () => {
    expect(csp).toContain("default-src 'self'")
    expect(csp).toContain("object-src 'none'")
    expect(csp).toContain("frame-ancestors 'none'")
    expect(cspDirective("style-src")).toBe("'self' 'unsafe-inline'")
    expect(cspDirective("style-src-attr")).toBe("'unsafe-inline'")
    expect(cspDirective("worker-src")).toBe("'self'")
    expect(cspDirective("manifest-src")).toBe("'self'")
    expect(cspDirective("script-src")).toBe(
      "'self' 'sha256-HRGnYJPEI54GBA4djdeMdG57TegvfRYLUx4VDz8xM7g='",
    )
    expect(csp).not.toMatch(/script-src[^;]*'unsafe-inline'/)
    expect(cspDirective("img-src")).toBe("'self' data:")
    expect(csp).not.toMatch(/img-src[^;]*https?:\/\//)
    expect(nginxConf).toContain("sha256-")
  })

  it("pins the shell cache headers and the worker/manifest CSP", () => {
    expect(nginxConf).toContain("map $uri $cache_control")
    expect(nginxConf).toContain("add_header Cache-Control $cache_control always")
    for (const shell of [
      "/",
      "/index.html",
      "/offline.html",
      "/manifest.webmanifest",
      "/sw.js",
      "/today",
      "/overview",
      "/intents/alpha",
      "/settings",
    ]) {
      expect(cacheControlFor(shell), shell).toBe("no-cache")
    }
    expect(cacheControlFor("/assets/index-abc123.js")).toBe(
      "public, max-age=31536000, immutable",
    )
    expect(cacheControlFor("/healthz")).toBe("")
    expect(nginxConf).not.toContain("expires 1y")
  })
})
