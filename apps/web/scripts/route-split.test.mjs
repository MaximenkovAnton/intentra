import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"

const webRoot = process.cwd()
const manifestPath = join(webRoot, "dist/.vite/manifest.json")
const hasManifest = existsSync(manifestPath)
const TARGETS = [
  "src/components/shell/AppShell.tsx",
  "src/pages/SettingsPage.tsx",
  "src/pages/NotificationsPage.tsx",
  "src/pages/AgentsPage.tsx",
  "src/pages/IntentOfficePage.tsx",
]

const collect = (manifest, roots, edgeKeys) => {
  const visited = new Set()
  const queue = [...roots]
  while (queue.length > 0) {
    const key = queue.shift()
    if (key === undefined || visited.has(key)) continue
    const chunk = manifest[key]
    if (chunk === undefined) continue
    visited.add(key)
    for (const edgeKey of edgeKeys) {
      const edges = chunk[edgeKey]
      if (!Array.isArray(edges)) continue
      for (const edge of edges) queue.push(edge)
    }
  }
  return visited
}

const namesOf = (manifest, keys) => {
  const names = new Set()
  for (const key of keys) {
    names.add(key)
    const chunk = manifest[key]
    const src = chunk?.src
    if (typeof src === "string") names.add(src)
    const modules = chunk?.modules
    if (modules !== undefined && modules !== null) {
      for (const moduleName of Object.keys(modules)) names.add(moduleName)
    }
  }
  return names
}

describe.skipIf(!hasManifest)("route split", () => {
  it("keeps the authenticated shell and pages out of the entry's static imports", () => {
    expect(existsSync(manifestPath), "run the build before this test").toBe(true)
    const manifest = JSON.parse(readFileSync(manifestPath, "utf8"))
    const entryKey = Object.keys(manifest).find((key) => manifest[key].isEntry === true)
    expect(entryKey).toBeDefined()
    const entry = manifest[entryKey]

    const staticNames = namesOf(manifest, collect(manifest, entry.imports ?? [], ["imports"]))
    const dynamicNames = namesOf(
      manifest,
      collect(manifest, entry.dynamicImports ?? [], ["imports", "dynamicImports"]),
    )

    for (const target of TARGETS) {
      expect(staticNames.has(target), `${target} must not be in the entry's static imports`).toBe(
        false,
      )
      expect(dynamicNames.has(target), `${target} must be reachable through dynamicImports`).toBe(
        true,
      )
    }
    expect(TARGETS.filter((target) => staticNames.has(target))).toHaveLength(0)
    expect(TARGETS.filter((target) => dynamicNames.has(target))).toHaveLength(TARGETS.length)
  })
})
