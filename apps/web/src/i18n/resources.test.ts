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

  it("carries the intent workspace keys in both languages", () => {
    const read = (value: unknown, path: string): unknown =>
      path.split(".").reduce<unknown>(
        (current, key) =>
          typeof current === "object" && current !== null
            ? (current as Record<string, unknown>)[key]
            : undefined,
        value,
      )

    const required = [
      "intent.tabs.overview",
      "intent.rail.valueText",
      "intent.overview.nowTitle",
      "intent.overview.requiresYouTitle",
      "intent.overview.nextLabel",
      "intent.overview.memoryTitle",
      "intent.overview.filesTitle",
      "intent.office.drawerTitle",
      "intent.office.historyTitle",
      "intent.office.sendFailed",
      "intent.office.retry",
      "intent.office.counter",
      "intent.spec.versionsTitle",
      "intent.spec.latestBodyTitle",
      "intent.spec.selectedVersionHint",
      "intent.spec.notVerified",
      "intent.acceptance.title",
      "intent.acceptance.metOfTotal",
      "intent.acceptance.consequence",
      "intent.acceptance.acceptOnlyOwner",
      "intent.sticky.details",
    ]

    for (const path of required) {
      expect(typeof read(ru, path), `ru ${path}`).toBe("string")
      expect(typeof read(en, path), `en ${path}`).toBe("string")
    }
    for (const node of ["intake", "spec", "spec_critic", "plan", "build", "review", "accept"]) {
      expect(typeof read(ru, `intent.rail.nodes.${node}`), `ru rail ${node}`).toBe("string")
      expect(typeof read(en, `intent.rail.nodes.${node}`), `en rail ${node}`).toBe("string")
    }
    expect(JSON.stringify(ru)).not.toContain("API инкремента возвращает сообщения без списка")
    expect(JSON.stringify(en)).not.toContain(
      "the API of this increment does not list messages",
    )
  })
})
