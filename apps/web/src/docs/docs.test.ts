import { readFileSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { describe, expect, it } from "vitest"

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..")

const readDoc = (relativePath: string): string =>
  readFileSync(join(repoRoot, relativePath), "utf8")

const EXISTING_ROUTES = [
  "`/`",
  "`/projects`",
  "`/projects/:key`",
  "`/projects/:key/intents`",
  "`/intents/:id`",
  "`/runners`",
  "`/memory`",
  "`/settings`",
  "`/login`",
  "`/auth/error`",
] as const

describe("repository documentation", () => {
  it("documents the foundation contract and decisions", () => {
    const agents = readDoc("AGENTS.md")
    const webUi = readDoc("docs/development/web-ui.md")
    const adr = readDoc("docs/adr/0001-pulse-design-foundation.md")

    for (const literal of ["mobile web", "PWA", "full parity"]) {
      expect(agents).toContain(literal)
    }
    expect(agents).not.toContain("do not add a mobile UI")
    expect(agents).toContain("Conventions — TypeScript")
    expect(agents).toContain("cargo fmt --check")

    for (const route of EXISTING_ROUTES) {
      expect(webUi).toContain(route)
    }
    expect(webUi).toContain("/api/projects/:key/memory/search")
    expect(webUi).toContain("/api/projects/:key/memory/graph")
    expect(webUi).toContain("Planned (owner)")
    for (const owner of [
      "pulse-entry-shell",
      "pulse-today-intents",
      "pulse-read-models",
      "pulse-notifications-inapp",
    ]) {
      expect(webUi).toContain(owner)
    }
    expect(webUi).not.toContain("do not exist")
    expect(webUi).not.toContain("may not change the API/DB")

    const plannedAt = webUi.indexOf("## Planned (owner)")
    expect(plannedAt).toBeGreaterThan(-1)
    const unplanned = webUi.slice(0, plannedAt)
    const planned = webUi.slice(plannedAt)
    expect(unplanned).not.toContain("/today")
    expect(unplanned).not.toContain("/notifications")
    expect(planned).toContain("`/today`")
    expect(planned).toContain("`/intents`")
    expect(planned).toContain("`/notifications`")
    expect(planned).toContain("pulse-read-models")
    expect(planned).toContain("pulse-today-intents")
    expect(planned).toContain("pulse-notifications-inapp")

    expect(adr).toContain("Status: accepted")
    expect(adr).toContain("token layer")
    expect(adr).toContain("Radix")
    expect(adr).toContain("dark")
    expect(adr).toContain("system")
    expect(adr).toContain("sha256")
    expect(adr).toContain("split")
    expect(adr).toContain("184320")
    expect(adr).toContain("30720")
    expect(adr).toContain("180")
    expect(adr).toContain("30")
    expect(adr).toContain("39")
    expect(adr).toContain("--color-orb-highlight")
    expect(adr).toContain("legacy compatibility")
    expect(adr).toContain("dynamicImports")
    expect(adr).toContain("docs/capabilities/index.md")
  })
})
