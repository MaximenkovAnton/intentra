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
  "work.header.workspace",
  "work.header.filter",
  "work.header.questions.one",
  "work.header.questions.few",
  "work.header.questions.many",
  "work.header.acceptance.one",
  "work.header.freeRunners.one",
  "work.header.freeRunners.few",
  "work.header.freeRunners.many",
  "work.header.quiet",
  "work.header.create",
  "work.count.projects.one",
  "work.count.projects.few",
  "work.count.projects.many",
  "work.composer.statement",
  "work.composer.title",
  "work.composer.context",
  "work.composer.scopeLabel",
  "work.composer.scopeAssistant",
  "work.composer.scopeAll",
  "work.composer.scopeSearch",
  "work.composer.scopeEmpty",
  "work.composer.submit",
  "work.composer.offline",
  "work.filters.segmentsLabel",
  "work.filters.all",
  "work.filters.mine",
  "work.filters.active",
  "work.filters.queued",
  "work.filters.done",
  "work.filters.searchLabel",
  "work.filters.searchPlaceholder",
  "work.attention.title",
  "work.attention.quiet",
  "work.attention.questionCount",
  "work.attention.kinds.question",
  "work.attention.kinds.acceptance",
  "work.attention.kinds.gateFailed",
  "work.attention.kinds.runnerOffline",
  "work.attention.kinds.missingRunner",
  "work.attention.titles.runnerOffline",
  "work.attention.titles.missingRunner",
  "work.attention.actions.question",
  "work.attention.actions.acceptance",
  "work.attention.actions.gateFailed",
  "work.attention.actions.runnerOffline",
  "work.attention.actions.missingRunner",
  "work.rows.changePriority",
  "work.rows.projects",
  "work.rows.moreProjects",
  "work.rows.dots",
  "work.rows.author",
  "work.rows.paused",
  "work.rows.pause",
  "work.rows.resume",
  "work.rows.retry",
  "work.rows.timeActive",
  "work.rows.timeQueued",
  "work.rows.timeDone",
  "work.queue.title",
  "work.queue.empty",
  "work.queue.project",
  "work.queue.slots",
  "work.queue.legend",
  "work.queue.open",
  "work.health.title",
  "work.health.results",
  "work.health.checks",
  "work.health.checksValue",
  "work.health.runner",
  "work.health.asOf",
  "work.health.refresh",
  "work.health.empty",
  "work.list.loading",
  "work.list.error",
  "work.list.retry",
  "work.list.stale",
  "work.list.viewer",
  "work.list.emptyTitle",
  "work.list.emptyText",
  "work.list.noMatch",
  "palette.workspace",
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
  "notifications.toasts.escalation",
  "notifications.toasts.acceptance",
]

const DESIGN_FOUNDATION_KEYS = [
  "nav.work",
  "titles.work",
  "common.back",
  "workspace.switcher.trigger",
  "workspace.switcher.searchPlaceholder",
  "workspace.switcher.empty",
  "workspace.switcher.close",
  "workspace.switcher.roles.owner",
  "workspace.switcher.roles.editor",
  "workspace.switcher.roles.viewer",
  "priority.levels.urgent",
  "priority.levels.high",
  "priority.levels.normal",
  "priority.levels.low",
  "priority.consequences.urgent",
  "priority.consequences.high",
  "priority.consequences.normal",
  "priority.consequences.low",
  "priority.menuLabel",
  "priority.chipLabel",
  "work.filter.all",
  "work.filter.label",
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

  it.each(locales)("carries the design foundation keys in %s", (locale, resource) => {
    const missing = DESIGN_FOUNDATION_KEYS.filter((key) => {
      const value = read(resource, key)
      return typeof value !== "string" || value.trim() === ""
    })
    expect(missing, locale).toEqual([])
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
