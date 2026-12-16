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
  "intent.office.title",
  "intent.office.backToOverview",
  "intent.office.authorUnknown",
  "intent.office.authorSelf",
  "intent.office.intentra",
  "intent.office.customOption",
  "intent.office.customPlaceholder",
  "intent.office.customRequired",
  "intent.office.loadEarlier",
  "intent.office.historyEnd",
  "intent.office.notFound",
  "intent.participants.title",
  "intent.participants.owner",
  "intent.participants.you",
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
  "intent.acceptance.noTime",
  "intent.findings.title",
  "intent.time.inState",
  "runners.ownerGroup.you",
  "runners.revoked.title",
  "runners.revoked.hint",
  "runners.telemetry.maxParallel",
  "runners.telemetry.cpu",
  "runners.telemetry.ram",
  "runners.telemetry.agents",
  "runners.telemetry.cpuValue",
  "runners.telemetry.ramValue",
  "runners.telemetry.unitGib",
  "runners.telemetry.unavailable",
  "runners.owner",
  "runners.environments",
  "runners.agents.title",
  "runners.agents.codex",
  "runners.agents.claude",
  "runners.agents.deepseek",
  "runners.pagination.firstPage",
]

const STUDY_KEYS = [
  "intent.workflows.study",
  "intent.rail.nodes.intake",
  "intent.rail.nodes.spec",
  "intent.rail.nodes.spec_critic",
  "intent.rail.nodes.plan",
  "intent.rail.nodes.build",
  "intent.rail.nodes.review",
  "intent.rail.nodes.verify",
  "intent.rail.nodes.accept",
  "intent.rail.nodes.discuss",
  "intent.rail.nodes.research",
  "intent.rail.nodes.reproduce",
  "intent.rail.nodes.tests",
  "intent.rail.nodes.docs",
  "intent.build.stageStatuses.pending",
  "intent.build.stageStatuses.running",
  "intent.build.stageStatuses.succeeded",
  "intent.build.stageStatuses.failed",
  "intent.build.stageStatuses.blocked",
  "intent.build.stageStatuses.cancelled",
  "memory.study.title",
  "memory.study.refresh",
  "memory.study.blocked",
  "memory.study.loading",
  "memory.study.stage",
  "memory.study.failedReason",
  "memory.study.loadError",
  "memory.study.retry",
  "memory.study.states.none",
  "memory.study.states.waiting_runner",
  "memory.study.states.researching",
  "memory.study.states.reviewing",
  "memory.study.states.awaiting_acceptance",
  "memory.study.states.accepted",
  "memory.study.states.rejected",
  "memory.study.states.failed",
  "memory.study.reasons.no_runner",
  "memory.study.reasons.no_source",
  "memory.study.reasons.study_running",
]

const SOURCE_SET_KEYS = [
  "memory.sourcesTitle",
  "memory.sources.whole",
  "memory.sources.selected",
  "memory.sources.empty",
  "memory.sources.pathLabel",
  "memory.sources.pathPlaceholder",
  "memory.sources.add",
  "memory.sources.remove",
  "memory.sources.invalidPath",
  "memory.sources.save",
  "memory.sources.useWhole",
  "memory.sources.noRepository",
  "memory.sources.loadError",
  "memory.sources.retry",
]

const RETIRED_FRONT_OFFICE_KEYS = [
  "intent.office.drawerTitle",
  "intent.office.roles.user",
  "intent.office.roles.assistant",
  "intent.office.cardTitle",
  "intent.office.cardEmpty",
  "intent.office.objective",
  "intent.office.chatTitle",
  "intent.office.chatHint",
  "intent.office.later",
  "intent.office.optionRequired",
  "intent.context.participantsGap",
  "intent.context.participants",
  "intent.context.creator",
  "intent.context.you",
  "stub.message",
]

const FRONT_OFFICE_KEYS = [
  "intent.office.title",
  "intent.office.backToOverview",
  "intent.office.authorUnknown",
  "intent.office.authorSelf",
  "intent.office.intentra",
  "intent.office.customOption",
  "intent.office.customPlaceholder",
  "intent.office.customRequired",
  "intent.office.loadEarlier",
  "intent.office.historyEnd",
  "intent.office.notFound",
  "intent.participants.title",
  "intent.participants.owner",
  "intent.participants.you",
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

  it.each(locales)("carries the study keys in %s", (locale, resource) => {
    const missing = STUDY_KEYS.filter((key) => {
      const value = read(resource, key)
      return typeof value !== "string" || value.trim() === ""
    })
    expect(missing, locale).toEqual([])
  })

  it.each(locales)("carries the source set keys in %s", (locale, resource) => {
    const missing = SOURCE_SET_KEYS.filter((key) => {
      const value = read(resource, key)
      return typeof value !== "string" || value.trim() === ""
    })
    expect(missing, locale).toEqual([])
  })

  it.each(locales)("keeps the study refresh label distinct from the banner refresh in %s", (locale, resource) => {
    const studyRefresh = read(resource, "memory.study.refresh")
    const bannerRefresh = read(resource, "memory.refresh")
    expect(typeof studyRefresh).toBe("string")
    expect(typeof bannerRefresh).toBe("string")
    expect(studyRefresh, locale).not.toBe(bannerRefresh)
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

  it("carries the front-office keys in en", () => {
    const missing = FRONT_OFFICE_KEYS.filter((key) => {
      const value = read(en, key)
      return typeof value !== "string" || value.trim() === ""
    })
    expect(missing).toEqual([])
  })

  it("retires the front-office keys in en", () => {
    const present = RETIRED_FRONT_OFFICE_KEYS.filter((key) => read(en, key) !== undefined)
    expect(present).toEqual([])
  })

  it("has no empty strings in either locale", () => {
    const empty = [...flatten(en), ...flatten(ru)].filter(([, value]) => value.trim() === "")
    expect(empty).toEqual([])
  })
})
