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
  "agents.row.expand",
  "agents.row.collapse",
  "memory.breadcrumbs.label",
  "intents.index.searchLabel",
  "intents.index.searchPlaceholder",
  "intents.index.searchClear",
  "intents.index.filters",
  "intents.index.filtersCount",
  "intents.index.filterTitle",
  "intents.index.filterState",
  "intents.index.filterProject",
  "intents.index.filterStage",
  "intents.index.filterAll",
  "intents.index.filterNote",
  "intents.index.filterReset",
  "intents.index.reset",
  "intents.index.groups.active",
  "intents.index.groups.queued",
  "intents.index.groups.done",
  "intents.index.noMatchTitle",
  "intents.index.noMatchDescription",
  "intents.index.listEnd",
  "intents.index.loadMore",
  "intents.index.loadingMore",
  "intents.index.timeInState",
  "intents.index.timeQueued",
  "intents.index.timeCompleted",
  "intents.index.timeUnknown",
  "intents.index.emptyAll",
  "common.copy",
  "common.copied",
  "titles.overview",
  "nav.overview",
  "overview.eyebrow",
  "overview.subtitle",
  "overview.scope",
  "overview.attention",
  "overview.work",
  "overview.system",
  "overview.results",
  "overview.runnersNote",
  "overview.runners.online",
  "overview.runners.active",
  "overview.runners.offline",
  "overview.runners.revoked",
  "overview.runners.empty",
  "overview.attentionQuiet",
  "overview.workQuiet",
  "overview.resultsQuiet",
  "overview.awaiting",
  "overview.checkResult",
  "overview.openIntent",
  "overview.allIntents",
  "overview.resultsAll",
  "overview.completed",
  "overview.updated",
  "overview.refresh",
  "overview.readOnly",
  "overview.error",
  "overview.retry",
  "overview.emptyTitle",
  "overview.emptyText",
  "overview.emptyAction",
  "overview.resultsError",
  "titles.intentContext",
  "titles.intentExecution",
  "titles.intentAcceptance",
  "titles.intentOffice",
  "titles.notificationChannels",
  "settings.notificationsLink",
  "channels.title",
  "settings.timezone",
  "settings.timezoneHint",
  "settings.timezoneError",
  "channels.events.title",
  "channels.events.hint",
  "channels.events.alwaysOn",
  "channels.channels.inApp",
  "channels.quietHours.timezoneHint",
  "channels.quietHours.timezoneLink",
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

const RETIRED_KEYS = [
  "channels.enabled",
  "channels.disabled",
  "channels.matrix.title",
  "channels.matrix.hint",
  "channels.matrix.kind",
  "channels.matrix.inApp",
  "channels.matrix.toggle",
  "channels.quietHours.timezone",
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

  it.each(locales)("retires the matrix keys in %s", (locale, resource) => {
    const present = RETIRED_KEYS.filter((key) => read(resource, key) !== undefined)
    expect(present, locale).toEqual([])
  })

  it("has no empty strings in either locale", () => {
    const empty = [...flatten(en), ...flatten(ru)].filter(([, value]) => value.trim() === "")
    expect(empty).toEqual([])
  })
})
