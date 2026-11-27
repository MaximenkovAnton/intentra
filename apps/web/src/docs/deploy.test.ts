import { readFileSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { describe, expect, it } from "vitest"

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..")
const nginxConf = readFileSync(join(repoRoot, "infra/compose/nginx.conf"), "utf8")

const csp = /Content-Security-Policy "([^"]+)"/.exec(nginxConf)?.[1] ?? ""

describe("deployed CSP", () => {
  it("keeps script-src hash-pinned and relaxes style-src only", () => {
    expect(csp).toContain("default-src 'self'")
    expect(csp).toContain("object-src 'none'")
    expect(csp).toContain("frame-ancestors 'none'")
    expect(csp).toContain("style-src 'self' 'unsafe-inline'")
    expect(csp).toContain("script-src 'self' 'sha256-")
    expect(csp).not.toMatch(/script-src[^;]*'unsafe-inline'/)
    expect(csp).toContain("sha256-HRGnYJPEI54GBA4djdeMdG57TegvfRYLUx4VDz8xM7g=")
    expect(csp).toContain("img-src 'self' data:")
    expect(nginxConf).toContain("sha256-")
  })
})
