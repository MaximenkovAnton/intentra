import { readFileSync, readdirSync } from "node:fs"
import { resolve, sep } from "node:path"
import { describe, expect, it } from "vitest"

const srcDir = resolve(process.cwd(), "src")
const primitivesDir = resolve(srcDir, "ui", "primitives")

const listSourceFiles = (dir: string): string[] =>
  readdirSync(dir, { recursive: true })
    .map((entry) => resolve(dir, String(entry)))
    .filter((file) => /\.(ts|tsx)$/.test(file) && !file.includes(".test."))

const sourceFiles = listSourceFiles(srcDir)
const primitiveFiles = listSourceFiles(primitivesDir)
const read = (file: string): string => readFileSync(file, "utf8")

const valueImportSpecifiers = (source: string): string[] => {
  const pattern =
    /(?:import|export)\s+(?!type\s)(?:[^"']*?\s+from\s+)?["']([^"']+)["']|import\s*\(\s*["']([^"']+)["']\s*\)/g
  return Array.from(source.matchAll(pattern), (match) => match[1] ?? match[2] ?? "")
}

const typeImportSpecifiers = (source: string): string[] => {
  const pattern = /(?:import|export)\s+type\s+(?:[^"']*?\s+from\s+)?["']([^"']+)["']/g
  return Array.from(source.matchAll(pattern), (match) => match[1] ?? "")
}

const stageRailFile = resolve(primitivesDir, "StageRail.tsx")

const allowedTypeImport = (file: string, specifier: string): boolean =>
  file === stageRailFile && specifier === "../../api/types"

const forbiddenSpecifier = (specifier: string): boolean => {
  if (specifier === "@tanstack/react-router" || specifier.startsWith("@tanstack/react-router/")) {
    return true
  }
  return ["api", "components", "pages", "router", "i18n"].some((segment) =>
    new RegExp(`(^|/)${segment}(/|$)`).test(specifier),
  )
}

describe("keeps Radix inside primitives and data out of them", () => {
  it("imports @radix-ui only from the primitive layer", () => {
    expect(sourceFiles.length).toBeGreaterThan(0)
    expect(primitiveFiles.length).toBeGreaterThan(0)
    const outside = sourceFiles.filter(
      (file) => !file.startsWith(`${primitivesDir}${sep}`) && read(file).includes("@radix-ui/"),
    )
    expect(outside).toEqual([])
  })

  it("keeps data, pages, router and i18n out of primitive imports", () => {
    const offenders = primitiveFiles.flatMap((file) => {
      const source = read(file)
      const valueOffenders = valueImportSpecifiers(source)
        .filter(forbiddenSpecifier)
        .map((specifier) => `${file}: ${specifier}`)
      const typeOffenders = typeImportSpecifiers(source)
        .filter((specifier) => forbiddenSpecifier(specifier) && !allowedTypeImport(file, specifier))
        .map((specifier) => `${file}: ${specifier}`)
      return [...valueOffenders, ...typeOffenders]
    })
    expect(offenders).toEqual([])
  })

  it("still forbids runtime imports of data modules from primitives", () => {
    const runtime = `import { STAGE_KINDS } from "../../api/types"`
    expect(valueImportSpecifiers(runtime).filter(forbiddenSpecifier)).toEqual(["../../api/types"])

    const reExport = `export { STAGE_KINDS } from "../../api/types"`
    expect(valueImportSpecifiers(reExport).filter(forbiddenSpecifier)).toEqual(["../../api/types"])

    const starReExport = `export * from "../../api/types"`
    expect(valueImportSpecifiers(starReExport).filter(forbiddenSpecifier)).toEqual(["../../api/types"])

    const typeOnly = `import type { StageKindValue } from "../../api/types"`
    expect(valueImportSpecifiers(typeOnly).filter(forbiddenSpecifier)).toEqual([])
    expect(typeImportSpecifiers(typeOnly)).toEqual(["../../api/types"])

    const typeOnlyReExport = `export type { StageKindValue } from "../../api/types"`
    expect(valueImportSpecifiers(typeOnlyReExport).filter(forbiddenSpecifier)).toEqual([])
    expect(typeImportSpecifiers(typeOnlyReExport)).toEqual(["../../api/types"])
  })

  it("keeps app components out of the primitive imports", () => {
    expect(forbiddenSpecifier("../../components/shell/WorkspaceSwitcher")).toBe(true)
    expect(forbiddenSpecifier("../../components/intent/IntentRow")).toBe(true)
    expect(forbiddenSpecifier("../icons/icons")).toBe(false)
    const offenders = primitiveFiles.flatMap((file) => {
      const source = read(file)
      return [...valueImportSpecifiers(source), ...typeImportSpecifiers(source)]
        .filter((specifier) => /(^|\/)components(\/|$)/.test(specifier))
        .map((specifier) => `${file}: ${specifier}`)
    })
    expect(offenders).toEqual([])
  })

  it("keeps user-facing strings out of primitive source", () => {
    const cyrillic = primitiveFiles.filter((file) => /[А-ЯЁа-яё]/.test(read(file)))
    expect(cyrillic).toEqual([])
    const hardCodedNames = primitiveFiles.filter((file) =>
      /(?:aria-label|alt)="[A-Za-zА-Яа-я]/.test(read(file)),
    )
    expect(hardCodedNames).toEqual([])
  })
})
