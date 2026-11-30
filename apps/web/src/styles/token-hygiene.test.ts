import { readFileSync, readdirSync } from "node:fs"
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

const isScannedSource = (file: string): boolean => /\.(css|ts|tsx)$/.test(file)
const isExcluded = (file: string): boolean =>
  file.endsWith("tokens.css") ||
  file.endsWith("fonts.css") ||
  file.endsWith("/theme/theme.ts") ||
  /\.test\.(ts|tsx)$/.test(file)

const indexHtml = readFileSync(resolve(webRoot, "index.html"), "utf8").replace(
  /<meta name="theme-color"[^>]*\/>/,
  "",
)

const scannedFiles = [...walk(srcDir), resolve(webRoot, "index.html")].filter(
  (file) => isScannedSource(file) && !isExcluded(file),
)

const tokensCss = readFileSync(resolve(srcDir, "styles/tokens.css"), "utf8")
const legacyMarker = "/* legacy compatibility */"
const legacyMarkerIndex = tokensCss.indexOf(legacyMarker)

const parseDeclarations = (css: string): string[] => {
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, "")
  const names: string[] = []
  const pattern = /([^{}]+)\{([^{}]*)\}/g
  let match = pattern.exec(clean)
  while (match !== null) {
    for (const declaration of (match[2] ?? "").split(";")) {
      const separator = declaration.indexOf(":")
      if (separator === -1) continue
      const name = declaration.slice(0, separator).trim()
      if (name.startsWith("--")) names.push(name)
    }
    match = pattern.exec(clean)
  }
  return names
}

const declaredBeforeMarker = parseDeclarations(
  legacyMarkerIndex === -1 ? tokensCss : tokensCss.slice(0, legacyMarkerIndex),
)
const declaredInLegacyBlock = parseDeclarations(legacyMarkerIndex === -1 ? "" : tokensCss.slice(legacyMarkerIndex))

const legacyOnlyNames = [
  "--color-accent-hover",
  "--color-danger-hover",
  "--font-size-xs",
  "--font-size-sm",
  "--font-size-md",
  "--font-size-lg",
  "--font-size-xl",
  "--font-size-2xl",
  "--font-weight-regular",
  "--font-weight-medium",
  "--font-weight-bold",
  "--line-height-tight",
  "--line-height-normal",
  "--shadow-card",
  "--shadow-focus",
  "--transition-fast",
]

const expectedLegacyNames = [...legacyOnlyNames, "--font-family-sans", "--font-family-mono"].sort()

const tokenLayerFiles = [
  "styles/base.css",
  "styles/primitives.css",
  "styles/public.css",
  "styles/landing.css",
  "styles/screens.css",
  "styles/shell.css",
]

const collectVarNames = (css: string): string[] => {
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, "")
  return [...clean.matchAll(/var\(\s*(--[a-z0-9-]+)/g)].map((match) => match[1] ?? "")
}

const tsxFiles = walk(srcDir).filter(
  (file) => file.endsWith(".tsx") && !file.endsWith(".test.tsx"),
)

const inlineAssignedNames = new Set(
  tsxFiles.flatMap((file) =>
    [...readFileSync(file, "utf8").matchAll(/["'](--[a-z0-9-]+)["']\s*:/g)].map(
      (match) => match[1] ?? "",
    ),
  ),
)

describe("token hygiene", () => {
  it("declares every custom property consumed by the stylesheets", () => {
    const declaredNames = new Set([...declaredBeforeMarker, ...declaredInLegacyBlock])
    const consumedNames = new Set(
      tokenLayerFiles.flatMap((file) =>
        collectVarNames(readFileSync(resolve(srcDir, file), "utf8")),
      ),
    )
    expect(consumedNames.size).toBeGreaterThan(0)
    const missing = [...consumedNames].filter(
      (name) => !declaredNames.has(name) && !inlineAssignedNames.has(name),
    )
    expect(missing).toEqual([])
  })

  it("has no raw colour or font-size px outside the token layer", () => {
    expect(scannedFiles.length).toBeGreaterThan(0)
    expect(scannedFiles.map((file) => relative(webRoot, file))).toEqual(
      expect.arrayContaining(["src/styles/public.css", "src/styles/shell.css"]),
    )
    for (const file of scannedFiles) {
      const label = relative(webRoot, file)
      const content = file.endsWith("index.html") ? indexHtml : readFileSync(file, "utf8")
      expect(content, `${label}: hex colour`).not.toMatch(/#[0-9a-fA-F]{3,8}/)
      expect(content, `${label}: rgb colour`).not.toMatch(/\brgba?\(/)
      expect(content, `${label}: hsl colour`).not.toMatch(/\bhsla?\(/)
      expect(content, `${label}: px font-size`).not.toMatch(/font-size:\s*[0-9.]+px/)
    }

    expect(legacyMarkerIndex).toBeGreaterThan(-1)
    expect(tokensCss).toContain("legacy compatibility")
    for (const name of legacyOnlyNames) {
      expect(declaredBeforeMarker, `${name} must live only in the legacy block`).not.toContain(name)
      expect(declaredInLegacyBlock, `${name} must be declared in the legacy block`).toContain(name)
    }
    expect([...new Set(declaredInLegacyBlock)].sort()).toEqual(expectedLegacyNames)
    expect(declaredInLegacyBlock.some((name) => name.startsWith("--radius-") || name.startsWith("--space-"))).toBe(
      false,
    )
  })
})
