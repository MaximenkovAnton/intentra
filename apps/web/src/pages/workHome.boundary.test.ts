import { existsSync, readFileSync, readdirSync } from "node:fs"
import { relative, resolve } from "node:path"
import { describe, expect, it } from "vitest"

const webRoot = process.cwd()
const srcDir = resolve(webRoot, "src")

const walk = (directory: string): string[] => {
  const files: string[] = []
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const fullPath = resolve(directory, entry.name)
    if (entry.isDirectory()) files.push(...walk(fullPath))
    else files.push(fullPath)
  }
  return files
}

const workComponentsDir = resolve(srcDir, "components/work")

const workSurface = [
  resolve(srcDir, "pages/WorkHomePage.tsx"),
  ...walk(workComponentsDir),
]

const isHandWritten = (file: string): boolean =>
  /\.(ts|tsx)$/.test(file) &&
  !file.endsWith("api/schema.d.ts") &&
  !/\.test\.(ts|tsx)$/.test(file) &&
  !relative(srcDir, file).startsWith("test/")

const FORBIDDEN_HOOKS = [
  "useNotifications",
  "useUnreadCount",
  "useToday",
  "useIntentList",
  "useSearch",
  "useQueue",
]

const readModelImports = (source: string): string[] =>
  [...source.matchAll(/import\s+(?:type\s+)?\{([^}]*)\}\s+from\s+["'][^"']*readModels["']/g)]
    .flatMap((match) => (match[1] ?? "").split(","))
    .map((name) => name.trim().split(/\s+as\s+/)[0] ?? "")
    .filter((name) => name !== "")

const handWritten = walk(srcDir).filter(isHandWritten)

describe("Work data boundary", () => {
  it("keeps the Work page and components on the Work read model", () => {
    for (const file of workSurface) {
      const source = readFileSync(file, "utf8")
      const label = relative(webRoot, file)
      expect(existsSync(file), `${label} must exist`).toBe(true)
      expect(source, `${label}: direct fetch`).not.toMatch(/\bfetch\s*\(/)
      const imported = readModelImports(source)
      for (const hook of FORBIDDEN_HOOKS) {
        expect(imported, `${label}: imports ${hook} directly`).not.toContain(hook)
      }
    }
  })

  it("keeps every Work read on useWork", () => {
    const page = readFileSync(resolve(srcDir, "pages/WorkHomePage.tsx"), "utf8")
    expect(readModelImports(page)).toContain("useWork")
  })

  it("retires the old surfaces and keeps Work on one read model", () => {
    expect(readModelImports(readFileSync(resolve(srcDir, "pages/WorkHomePage.tsx"), "utf8"))).toContain(
      "useWork",
    )
    for (const retired of [
      "pages/OverviewPage.tsx",
      "pages/IntentsPage.tsx",
      "components/IntentCreateDialog.tsx",
    ]) {
      expect(existsSync(resolve(srcDir, retired)), `${retired} must be retired`).toBe(false)
    }
    for (const file of handWritten) {
      const label = relative(webRoot, file)
      const source = readFileSync(file, "utf8")
      expect(source, `${label}: /api/today`).not.toContain("/api/today")
      expect(source, `${label}: useToday`).not.toMatch(/\buseToday\b/)
      expect(source, `${label}: retired page`).not.toMatch(
        /\b(OverviewPage|IntentsPage|IntentCreateDialog)\b/,
      )
    }
  })

  it("names the capability documents of the Work home", () => {
    for (const capability of [
      "docs/capabilities/web-app-shell.md",
      "docs/capabilities/web-intent-workspace.md",
      "docs/capabilities/web-notifications.md",
      "docs/capabilities/web-runners.md",
    ]) {
      expect(existsSync(resolve(webRoot, "..", "..", capability)), `${capability} must exist`).toBe(
        true,
      )
    }
  })

  it("ships every Work component block", () => {
    for (const component of [
      "WorkHeader",
      "Composer",
      "FilterBar",
      "AttentionCard",
      "IntentRow",
      "QueueStrip",
      "SystemHealth",
    ]) {
      expect(existsSync(resolve(workComponentsDir, `${component}.tsx`))).toBe(true)
    }
    expect(existsSync(resolve(srcDir, "components/shell/useRouteWorkspace.ts"))).toBe(true)
    expect(existsSync(resolve(srcDir, "pages/workHome.ts"))).toBe(true)
  })
})
