import { describe, expect, it } from "vitest"
import type { WorkAttention } from "@intentra/contracts"
import {
  attentionActionKey,
  attentionHref,
  attentionSummaryOf,
  headerStatus,
  intentBodyOf,
  resolveWorkSearch,
  segmentOf,
  titleFromStatement,
  workRowState,
  workspaceMarkOf,
} from "./workHome"
import { workView } from "../test/fixtures"

const card = (overrides: Partial<WorkAttention>): WorkAttention => ({
  ...workView.attention[0]!,
  ...overrides,
})

const TITLE_CASES: ReadonlyArray<[string, string]> = [
  ["Add a queue strip to Work. Then more.", "Add a queue strip to Work"],
  ["  Add   a queue strip.\nThen more.  ", "Add a queue strip"],
  ["No sentence end here", "No sentence end here"],
  ["Exclamation! Next sentence.", "Exclamation"],
  ["Question? Next sentence.", "Question"],
  ["Multi... end", "Multi"],
  ["Trailing dots...", "Trailing dots"],
  ["Hello.", "Hello"],
  ["", ""],
  ["   ", ""],
  [`${"a".repeat(250)}. next`, "a".repeat(200)],
]

describe("workHome", () => {
  it.each(TITLE_CASES)("derives the title from %j", (statement, expected) => {
    expect(titleFromStatement(statement)).toBe(expected)
  })

  it.each([
    ["all", "all"],
    ["mine", "mine"],
    ["active", "active"],
    ["queued", "queued"],
    ["done", "done"],
    ["building", "all"],
    ["", "all"],
    [undefined, "all"],
    [42, "all"],
  ] as const)("maps %j to the segment %s", (value, expected) => {
    expect(segmentOf(value)).toBe(expected)
  })

  const RESOLVE_CASES: ReadonlyArray<
    [
      {
        search: { workspace?: unknown; project?: unknown; segment?: unknown }
        contextProjectKeys: readonly string[]
        workProjectKeys: readonly string[] | undefined
        firstReadFailedOnProject: boolean
      },
      ReturnType<typeof resolveWorkSearch>,
    ]
  > = [
    [
      {
        search: { workspace: "platform", project: "alpha", segment: "active" },
        contextProjectKeys: ["alpha", "api"],
        workProjectKeys: ["alpha", "api"],
        firstReadFailedOnProject: false,
      },
      null,
    ],
    [
      {
        search: { workspace: "other" },
        contextProjectKeys: [],
        workProjectKeys: undefined,
        firstReadFailedOnProject: false,
      },
      { workspace: "platform" },
    ],
    [
      {
        search: { project: "ghost" },
        contextProjectKeys: ["alpha"],
        workProjectKeys: undefined,
        firstReadFailedOnProject: false,
      },
      { workspace: "platform" },
    ],
    [
      {
        search: { project: "alpha" },
        contextProjectKeys: ["alpha", "api"],
        workProjectKeys: ["api"],
        firstReadFailedOnProject: false,
      },
      { workspace: "platform" },
    ],
    [
      {
        search: { project: "alpha" },
        contextProjectKeys: ["alpha"],
        workProjectKeys: undefined,
        firstReadFailedOnProject: true,
      },
      { workspace: "platform" },
    ],
    [
      {
        search: { project: "alpha" },
        contextProjectKeys: ["alpha"],
        workProjectKeys: undefined,
        firstReadFailedOnProject: false,
      },
      { workspace: "platform", project: "alpha" },
    ],
    [
      {
        search: { segment: "all" },
        contextProjectKeys: [],
        workProjectKeys: undefined,
        firstReadFailedOnProject: false,
      },
      { workspace: "platform" },
    ],
    [
      {
        search: { segment: "building" },
        contextProjectKeys: [],
        workProjectKeys: undefined,
        firstReadFailedOnProject: false,
      },
      { workspace: "platform" },
    ],
    [
      {
        search: { workspace: "other", project: "alpha", segment: "active" },
        contextProjectKeys: ["alpha"],
        workProjectKeys: ["alpha"],
        firstReadFailedOnProject: false,
      },
      { workspace: "platform", project: "alpha", segment: "active" },
    ],
    [
      {
        search: { project: "ghost", segment: "done" },
        contextProjectKeys: [],
        workProjectKeys: undefined,
        firstReadFailedOnProject: false,
      },
      { workspace: "platform", segment: "done" },
    ],
  ]

  it.each(RESOLVE_CASES)("resolves the Work search to %j", (input, expected) => {
    expect(
      resolveWorkSearch({
        ...input,
        workspaceKey: "platform",
      }),
    ).toEqual(expected)
  })

  const HREF_CASES: ReadonlyArray<[Partial<WorkAttention>, string]> = [
    [
      {
        kind: "question",
        intentId: "00000000-0000-4000-8000-000000000101",
        questionId: "00000000-0000-4000-8000-000000000201",
      },
      "/intents/00000000-0000-4000-8000-000000000101?q=00000000-0000-4000-8000-000000000201",
    ],
    [
      {
        kind: "acceptance",
        intentId: "00000000-0000-4000-8000-000000000105",
      },
      "/intents/00000000-0000-4000-8000-000000000105?panel=acceptance",
    ],
    [
      {
        kind: "gate_failed",
        intentId: "00000000-0000-4000-8000-000000000104",
        taskId: "task-1",
      },
      "/intents/00000000-0000-4000-8000-000000000104?panel=execution&task=task-1",
    ],
    [
      {
        kind: "gate_failed",
        intentId: "00000000-0000-4000-8000-000000000104",
        taskId: null,
      },
      "/intents/00000000-0000-4000-8000-000000000104?panel=execution",
    ],
    [
      {
        kind: "runner_offline",
        runnerId: "00000000-0000-4000-8000-000000000301",
      },
      "/runners?runner=00000000-0000-4000-8000-000000000301",
    ],
    [
      {
        kind: "missing_runner",
        projectKeys: ["gamma"],
      },
      "/projects/gamma/runners",
    ],
  ]

  it.each(HREF_CASES)("builds the target for $kind", (overrides, expected) => {
    expect(attentionHref(card(overrides))).toBe(expected)
  })

  it("falls back to a safe target when the card has no identifier", () => {
    expect(attentionHref(card({ kind: "question", intentId: null, questionId: null }))).toBe(
      "/work",
    )
    expect(attentionHref(card({ kind: "acceptance", intentId: null }))).toBe("/work")
    expect(attentionHref(card({ kind: "gate_failed", intentId: null }))).toBe("/work")
    expect(attentionHref(card({ kind: "runner_offline", runnerId: null }))).toBe("/runners")
    expect(attentionHref(card({ kind: "missing_runner", projectKeys: [] }))).toBe("/work")
  })

  it.each([
    ["question", "work.attention.actions.question"],
    ["acceptance", "work.attention.actions.acceptance"],
    ["gate_failed", "work.attention.actions.gateFailed"],
    ["runner_offline", "work.attention.actions.runnerOffline"],
    ["missing_runner", "work.attention.actions.missingRunner"],
  ] as const)("names the %s action", (kind, expected) => {
    expect(attentionActionKey(kind)).toBe(expected)
  })

  it("summarises the header from the attention cards and the free runners", () => {
    expect(headerStatus(workView)).toEqual({
      questions: 2,
      acceptance: 1,
      freeRunners: 1,
    })
    expect(
      headerStatus({
        attention: [],
        queue: { ...workView.queue, runners: [] },
      }),
    ).toEqual({ questions: 0, acceptance: 0, freeRunners: 0 })
    expect(
      headerStatus({
        attention: [],
        queue: {
          ...workView.queue,
          runners: [
            { ...workView.queue.runners[0]!, free: 0 },
            { ...workView.queue.runners[0]!, runnerId: "offline", online: false, free: 2 },
          ],
        },
      }),
    ).toEqual({ questions: 0, acceptance: 0, freeRunners: 0 })
  })

  it.each([
    {
      title: "Alpha question",
      group: "active" as const,
      timeIso: "2026-01-01T01:00:00.000Z",
      projectKeys: ["alpha"],
      extraProjects: 0,
    },
    {
      title: "Api queued",
      group: "queued" as const,
      timeIso: "2026-01-01T02:00:00.000Z",
      projectKeys: ["api"],
      extraProjects: 0,
    },
    {
      title: "Api accepted",
      group: "done" as const,
      timeIso: "2026-01-01T03:30:00.000Z",
      projectKeys: ["api"],
      extraProjects: 0,
    },
    {
      title: "Beta failed",
      group: "active" as const,
      timeIso: "2026-01-01T04:00:00.000Z",
      projectKeys: ["beta"],
      extraProjects: 0,
    },
    {
      title: "Alpha and api acceptance",
      group: "active" as const,
      timeIso: "2026-01-01T05:00:00.000Z",
      projectKeys: ["alpha", "api"],
      extraProjects: 0,
    },
    {
      title: "Gamma work",
      group: "queued" as const,
      timeIso: "2026-01-01T06:00:00.000Z",
      projectKeys: ["gamma"],
      extraProjects: 0,
    },
  ])("maps the row body of $title", (expected) => {
    const intent = workView.intents.items.find((entry) => entry.title === expected.title)
    if (intent === undefined) throw new Error(`missing ${expected.title}`)
    expect(intentBodyOf(intent)).toEqual({
      group: expected.group,
      priority: intent.priority,
      projectKeys: expected.projectKeys,
      extraProjects: expected.extraProjects,
      timeIso: expected.timeIso,
    })
  })

  it("summarises attention for the compact tablet and phone card", () => {
    const summary = attentionSummaryOf(workView.attention)
    expect(summary.primary?.kind).toBe("question")
    expect(summary.questionCount).toBe(2)
    expect(summary.remaining).toBe(workView.attention.length - 1)
    expect(summary.remainingKinds).toContain("acceptance")
    expect(summary.remainingKinds).toContain("gate_failed")
    expect(attentionSummaryOf([])).toEqual({
      primary: null,
      questionCount: 0,
      remaining: 0,
      remainingKinds: [],
    })
  })

  it("derives the Work row state from the status and the attention cards", () => {
    const intent = (title: string) => {
      const found = workView.intents.items.find((entry) => entry.title === title)
      if (found === undefined) throw new Error(`missing ${title}`)
      return found
    }

    expect(workRowState(intent("Alpha question"), workView.attention)).toEqual({
      statusKey: "work.rows.states.question",
      tone: "warning",
      stageKey: "intent.rail.nodes.build",
    })
    expect(workRowState(intent("Beta failed"), workView.attention)).toEqual({
      statusKey: "work.rows.states.gateFailed",
      tone: "danger",
      stageKey: "intent.rail.nodes.build",
    })
    expect(workRowState(intent("Alpha and api acceptance"), workView.attention)).toEqual({
      statusKey: "intents.statuses.awaiting_acceptance",
      tone: "warning",
      stageKey: "intent.rail.nodes.build",
    })
    expect(workRowState(intent("Api accepted"), workView.attention)).toEqual({
      statusKey: "intents.statuses.accepted",
      tone: "success",
      stageKey: "intent.rail.nodes.accept",
    })
  })

  it("maps building to the live tone and keeps the stage separate", () => {
    const building = workView.intents.items.find((entry) => entry.status === "building")
    if (building === undefined) throw new Error("missing building intent")
    expect(workRowState(building, [])).toEqual({
      statusKey: "intents.statuses.building",
      tone: "live",
      stageKey: "intent.rail.nodes.build",
    })
  })

  it("derives the stage label when the row has no active stage", () => {
    const queued = workView.intents.items.find((entry) => entry.status === "planned")
    if (queued === undefined) throw new Error("missing planned intent")
    expect(workRowState(queued, []).stageKey).toBe("intent.rail.nodes.plan")
  })

  it("ignores attention cards that belong to another intent", () => {
    const gamma = workView.intents.items.find((entry) => entry.title === "Gamma work")
    if (gamma === undefined) throw new Error("missing gamma intent")
    expect(workRowState(gamma, workView.attention)).toEqual({
      statusKey: "work.rows.states.queued",
      tone: "info",
      stageKey: "intent.rail.nodes.plan",
    })
  })

  it("uses the queued and paused state words", () => {
    const planned = workView.intents.items.find((entry) => entry.status === "planned")
    if (planned === undefined) throw new Error("missing planned intent")
    expect(workRowState(planned, [])).toEqual({
      statusKey: "work.rows.states.queued",
      tone: "info",
      stageKey: "intent.rail.nodes.plan",
    })
    expect(workRowState({ ...planned, pausedAt: "2026-01-01T06:30:00.000Z" }, [])).toEqual({
      statusKey: "work.rows.states.paused",
      tone: "neutral",
      stageKey: "intent.rail.nodes.plan",
    })
  })

  it("keeps attention precedence over a paused row", () => {
    const waiting = workView.intents.items.find((entry) => entry.title === "Alpha question")
    if (waiting === undefined) throw new Error("missing question intent")
    expect(
      workRowState({ ...waiting, pausedAt: "2026-01-01T06:30:00.000Z" }, workView.attention),
    ).toEqual({
      statusKey: "work.rows.states.question",
      tone: "warning",
      stageKey: "intent.rail.nodes.build",
    })
  })

  it.each([
    ["Платформа", "ПЛ"],
    ["Дизайн-система", "ДС"],
    ["alpha", "AL"],
    ["  ", ""],
  ])("renders the workspace mark for %j as %j", (name, expected) => {
    expect(workspaceMarkOf(name)).toBe(expected)
  })

  it("counts the extra projects beyond the first three", () => {
    const intent = workView.intents.items[0]
    if (intent === undefined) throw new Error("missing intent")
    const fourProjects = {
      ...intent,
      projects: [
        { id: "a", key: "a", name: "A" },
        { id: "b", key: "b", name: "B" },
        { id: "c", key: "c", name: "C" },
        { id: "d", key: "d", name: "D" },
      ],
    }
    expect(intentBodyOf(fourProjects)).toMatchObject({
      projectKeys: ["a", "b", "c", "d"],
      extraProjects: 1,
    })
  })
})
