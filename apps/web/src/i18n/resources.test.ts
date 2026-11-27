import { describe, expect, it } from "vitest"
import { en } from "./en"
import { ru } from "./ru"

const leaves = (value: unknown, prefix = ""): { path: string; value: unknown }[] => {
  if (typeof value !== "object" || value === null) return [{ path: prefix, value }]
  return Object.entries(value as Record<string, unknown>).flatMap(([key, child]) =>
    leaves(child, prefix === "" ? key : `${prefix}.${key}`),
  )
}

describe("i18n resources", () => {
  it("keeps the ru and en resources structurally equal", () => {
    const ruLeaves = leaves(ru)
    const enLeaves = leaves(en)

    expect(enLeaves.map((leaf) => leaf.path)).toEqual(ruLeaves.map((leaf) => leaf.path))
    for (const leaf of [...ruLeaves, ...enLeaves]) {
      expect(typeof leaf.value, `${leaf.path} must be a string`).toBe("string")
      expect((leaf.value as string).trim().length, `${leaf.path} must not be empty`).toBeGreaterThan(0)
    }

    const topLevel = (value: unknown): string[] =>
      typeof value === "object" && value !== null ? Object.keys(value) : []
    const enTopLevel = topLevel(en)
    expect(enTopLevel).toEqual(topLevel(ru))
    for (const namespace of ["today", "intents", "projects", "runners", "palette"]) {
      expect(enTopLevel, `${namespace} namespace`).toContain(namespace)
    }
  })
})
