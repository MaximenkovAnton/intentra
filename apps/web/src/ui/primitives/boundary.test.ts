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

const importSpecifiers = (source: string): string[] => {
  const pattern = /(?:from\s+|import\s*\(\s*)["']([^"']+)["']/g
  const matches = source.matchAll(pattern)
  return Array.from(matches, (match) => match[1] ?? "")
}

const forbiddenSpecifier = (specifier: string): boolean => {
  if (specifier === "@tanstack/react-router" || specifier.startsWith("@tanstack/react-router/")) {
    return true
  }
  return ["api", "pages", "router", "i18n"].some((segment) =>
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
    const offenders = primitiveFiles.flatMap((file) =>
      importSpecifiers(read(file))
        .filter(forbiddenSpecifier)
        .map((specifier) => `${file}: ${specifier}`),
    )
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
