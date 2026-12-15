import { StageKindSchema } from "@intentra/contracts"
import { describe, expect, it } from "vitest"
import { stageLabelKey } from "../pages/intentWorkflow"
import { en } from "./en"
import { ru } from "./ru"

const leaves = (value: unknown, prefix = ""): { path: string; value: unknown }[] => {
  if (typeof value !== "object" || value === null) return [{ path: prefix, value }]
  return Object.entries(value as Record<string, unknown>).flatMap(([key, child]) =>
    leaves(child, prefix === "" ? key : `${prefix}.${key}`),
  )
}

const readLeaf = (value: unknown, path: string): unknown =>
  path.split(".").reduce<unknown>(
    (current, key) =>
      typeof current === "object" && current !== null
        ? (current as Record<string, unknown>)[key]
        : undefined,
    value,
  )

const textAt = (value: unknown, path: string): string => {
  const leaf = readLeaf(value, path)
  return typeof leaf === "string" ? leaf.trim() : ""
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

  it("carries the agent team keys in both languages", () => {
    const read = (value: unknown, path: string): unknown =>
      path.split(".").reduce<unknown>(
        (current, key) =>
          typeof current === "object" && current !== null
            ? (current as Record<string, unknown>)[key]
            : undefined,
        value,
      )

    for (const path of [
      "nav.agentTeam",
      "titles.agents",
      "more.agents",
      "agents.subtitle",
      "agents.tabs.agents",
      "agents.tabs.skills",
      "agents.forbidden",
      "agents.firstPageHint",
      "agents.create.agent",
      "agents.create.skill",
      "agents.form.slug",
      "agents.form.title",
      "agents.form.description",
      "agents.form.goal",
      "agents.form.stages",
      "agents.form.stacks",
      "agents.form.skills",
      "agents.form.enabled",
      "agents.form.slugInvalid",
      "agents.form.titleRequired",
      "agents.form.titleTooLong",
      "agents.form.descriptionTooLong",
      "agents.form.goalRequired",
      "agents.form.goalTooLong",
      "agents.form.skillsLimit",
      "agents.skills.titleRequired",
      "agents.skills.titleTooLong",
      "agents.skills.descriptionTooLong",
      "agents.skills.bodyTooLong",
      "agents.skills.sourceUrl",
      "agents.skills.sourceUrlHint",
      "agents.skills.sourceUrlInvalid",
      "agents.skills.sourceUrlTooLong",
      "agents.skills.sourceUpdatedAt",
      "agents.skills.refreshSource",
      "agents.delete.agentTitle",
      "agents.delete.agentText",
      "agents.delete.skillTitle",
      "agents.delete.skillText",
      "agents.delete.confirm",
    ]) {
      expect(typeof read(ru, path), `ru ${path}`).toBe("string")
      expect(typeof read(en, path), `en ${path}`).toBe("string")
    }
    for (const stage of ["intake", "spec", "spec_critic", "plan", "build", "review", "verify", "accept"]) {
      expect(typeof read(ru, `agents.stages.${stage}`), `ru agents.stages.${stage}`).toBe("string")
      expect(typeof read(en, `agents.stages.${stage}`), `en agents.stages.${stage}`).toBe("string")
    }
    for (const stack of [
      "typescript",
      "react",
      "node",
      "rust",
      "java",
      "kotlin",
      "infra",
      "tests",
      "docs",
      "other",
    ]) {
      expect(typeof read(ru, `agents.stacks.${stack}`), `ru agents.stacks.${stack}`).toBe("string")
      expect(typeof read(en, `agents.stacks.${stack}`), `en agents.stacks.${stack}`).toBe("string")
    }
    expect(read(ru, "nav.agentTeam")).toBe("Команда агентов")
    expect(read(en, "nav.agentTeam")).toBe("Agent team")
    expect(read(ru, "titles.agents")).toBe("Команда агентов")
    expect(read(ru, "more.agents")).toBe("Команда агентов")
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
      "intent.acceptance.researchTitle",
      "intent.office.start",
      "intent.workflows.research",
      "intent.sticky.details",
      "intentScreen.viewer",
      "intentScreen.panels.spec",
      "intentScreen.panels.plan",
      "intentScreen.panels.execution",
      "intentScreen.panels.checks",
      "intentScreen.panels.files",
      "intentScreen.panels.acceptance",
      "intentScreen.batch.title",
      "intentScreen.batch.submitAll",
      "intentScreen.batch.sent",
      "intentScreen.groups.reasons.runner_unbound",
      "intentScreen.now.title",
      "intentScreen.details.title",
      "notifications.journal.filters.resolved",
      "notifications.journal.filters.read",
      "notifications.states.resolved",
      "notifications.states.read",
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

  it("labels every stage kind in both locales", () => {
    for (const kind of StageKindSchema.options) {
      for (const resources of [ru, en]) {
        expect(textAt(resources, `agents.stages.${kind}`), `agents.stages.${kind}`).not.toBe("")
        expect(
          textAt(resources, `intent.build.stageKinds.${kind}`),
          `intent.build.stageKinds.${kind}`,
        ).not.toBe("")
      }
    }

    for (const kind of [
      "intake",
      "spec",
      "spec_critic",
      "plan",
      "build",
      "review",
      "verify",
      "accept",
      "discuss",
      "research",
      "reproduce",
      "tests",
      "docs",
    ] as const) {
      const key = stageLabelKey(kind)
      expect(key).toBe(`intent.rail.nodes.${kind}`)
      expect(textAt(ru, key), `ru ${key}`).not.toBe("")
      expect(textAt(en, key), `en ${key}`).not.toBe("")
    }
    expect(stageLabelKey("verify")).toBe("intent.rail.nodes.verify")

    expect(textAt(ru, "intents.statuses.dropped")).not.toBe("")
    expect(textAt(en, "intents.statuses.dropped")).not.toBe("")
  })
})
