import { describe, expect, it } from "vitest"
import { en } from "./en"
import { ru } from "./ru"

const flatten = (value: unknown, prefix = ""): Array<[string, string]> => {
  if (typeof value === "string") return [[prefix, value]]
  if (typeof value !== "object" || value === null) return []
  return Object.entries(value).flatMap(([key, nested]) =>
    flatten(nested, prefix === "" ? key : `${prefix}.${key}`),
  )
}

const keys = (resource: unknown): string[] => flatten(resource).map(([key]) => key).sort()

const UX_REFRESH_KEYS = [
  "stub.message",
  "intent.dots.label",
  "intent.dots.liveSuffix",
  "intent.dots.legend",
  "intent.dots.legendRegress",
  "intent.dots.legendTrigger",
  "intent.row.expand",
  "intent.row.collapse",
  "common.copy",
  "common.copied",
  "titles.overview",
  "titles.intentContext",
  "titles.intentExecution",
  "titles.intentAcceptance",
  "titles.intentOffice",
  "titles.intentTask",
  "intent.task.notFound",
  "intent.task.backToExecution",
  "intent.execution.workflowBadge",
  "intent.execution.emptyTitle",
  "intent.overview.positionEstablished",
  "intent.context.participantsGap",
  "intent.acceptance.noTime",
  "intent.findings.title",
  "intent.time.inState",
]

const read = (resource: unknown, path: string): unknown =>
  path.split(".").reduce<unknown>((current, segment) => {
    if (typeof current !== "object" || current === null) return undefined
    return (current as Record<string, unknown>)[segment]
  }, resource)

const locales: ReadonlyArray<[string, unknown]> = [
  ["en", en],
  ["ru", ru],
]

describe("i18n resources", () => {
  it("has every key in both locales", () => {
    expect(keys(en)).toEqual(keys(ru))
  })

  it.each(locales)("carries the ux-refresh keys in %s", (locale, resource) => {
    const missing = UX_REFRESH_KEYS.filter((key) => {
      const value = read(resource, key)
      return typeof value !== "string" || value.trim() === ""
    })
    expect(missing, locale).toEqual([])
  })

  it("has no empty strings in either locale", () => {
    const empty = [...flatten(en), ...flatten(ru)].filter(([, value]) => value.trim() === "")
    expect(empty).toEqual([])
  })
})
