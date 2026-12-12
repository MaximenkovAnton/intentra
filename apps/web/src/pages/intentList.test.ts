import { describe, expect, it } from "vitest"
import { STAGE_KINDS } from "../api/types"
import type { IntentStatus, IntentSummary, StageKindValue } from "../api/types"
import {
  INTENT_GROUPS,
  REVEAL_INITIAL,
  canonicalSearch,
  dotsFor,
  groupIntents,
  groupOf,
  groupsParam,
  matchesQuery,
  parseGroups,
  readReveal,
  resetReveal,
  writeReveal,
} from "./intentList"
import type { IntentGroup } from "./intentList"
import type { ProgressDotState } from "../ui/primitives/ProgressDots"

const base: IntentSummary = {
  id: "00000000-0000-4000-8000-000000000001",
  workspaceId: "00000000-0000-4000-8000-0000000000aa",
  workspaceKey: "alpha",
  project: { id: "00000000-0000-4000-8000-000000000011", key: "alpha", name: "Alpha" },
  projects: [{ id: "00000000-0000-4000-8000-000000000011", key: "alpha", name: "Alpha" }],
  title: "Намерение",
  status: "draft",
  priority: "normal",
  author: {
    userId: "00000000-0000-4000-8000-000000000002",
    name: "Автор",
    avatarUrl: null,
  },
  stage: null,
  runner: null,
  activeSince: "2026-01-01T00:00:00.000Z",
  elapsedMs: 0,
  findings: { open: 0, blocking: 0 },
  diff: { files: 0, additions: 0, deletions: 0 },
  branch: null,
  commit: null,
  prUrl: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  acceptedAt: null,
}

const summary = (overrides: Partial<IntentSummary>): IntentSummary => ({ ...base, ...overrides })

const STATUS_GROUPS: ReadonlyArray<[IntentStatus, IntentGroup]> = [
  ["draft", "queued"],
  ["clarifying", "queued"],
  ["specified", "queued"],
  ["critiqued", "queued"],
  ["planned", "queued"],
  ["building", "active"],
  ["verifying", "active"],
  ["awaiting_acceptance", "active"],
  ["accepted", "done"],
  ["rejected", "done"],
  ["cancelled", "done"],
  ["dropped", "done"],
]

const STAGE_DOTS: Record<StageKindValue, { before: number; done: number }> = {
  intake: { before: 0, done: 1 },
  spec: { before: 1, done: 2 },
  spec_critic: { before: 1, done: 2 },
  plan: { before: 2, done: 3 },
  build: { before: 3, done: 7 },
  review: { before: 3, done: 7 },
  verify: { before: 7, done: 8 },
  accept: { before: 8, done: 9 },
  discuss: { before: 0, done: 0 },
  research: { before: 1, done: 2 },
  reproduce: { before: 1, done: 2 },
  tests: { before: 3, done: 7 },
  docs: { before: 3, done: 7 },
}

const dots = (done: number, live: number | null): ProgressDotState[] =>
  Array.from({ length: 10 }, (_, index) => {
    if (index < done) return "done"
    if (index === live) return "live"
    return "queued"
  })

describe("intentList", () => {
  it("maps every intent status to exactly one group", () => {
    for (const [status, group] of STATUS_GROUPS) {
      expect(groupOf(status), status).toBe(group)
      const groups = groupIntents([summary({ status })])
      const populated = INTENT_GROUPS.filter((entry) => groups[entry].length === 1)
      expect(populated, status).toEqual([group])
    }
  })

  it("groups a dropped intent under done", () => {
    expect(groupOf("dropped")).toBe("done")
    const intent = summary({ status: "dropped" })
    expect(groupIntents([intent]).done).toContain(intent)
  })

  it("orders the active group by activeSince descending", () => {
    const groups = groupIntents([
      summary({ id: "a1", title: "active-old", status: "building", activeSince: "2026-01-01T00:00:00.000Z" }),
      summary({ id: "a2", title: "active-new", status: "verifying", activeSince: "2026-01-02T00:00:00.000Z" }),
    ])

    expect(groups.active.map((intent) => intent.title)).toEqual(["active-new", "active-old"])
  })

  it("orders the queued group by priority rank and keeps FIFO within a priority", () => {
    const titles = (intents: IntentSummary[]): string[] =>
      groupIntents(intents).queued.map((intent) => intent.title)

    expect(
      titles([
        summary({ id: "n", title: "normal", status: "draft", priority: "normal", createdAt: "2026-01-01T00:03:00.000Z" }),
        summary({ id: "l", title: "low", status: "draft", priority: "low", createdAt: "2026-01-01T00:01:00.000Z" }),
        summary({ id: "u", title: "urgent", status: "draft", priority: "urgent", createdAt: "2026-01-01T00:00:00.000Z" }),
        summary({ id: "h", title: "high", status: "draft", priority: "high", createdAt: "2026-01-01T00:02:00.000Z" }),
      ]),
    ).toEqual(["urgent", "high", "normal", "low"])

    expect(
      titles([
        summary({ id: "a-newer", title: "newer", status: "planned", createdAt: "2026-01-01T00:01:00.000Z" }),
        summary({ id: "z-older", title: "older", status: "planned", createdAt: "2026-01-01T00:00:00.000Z" }),
      ]),
    ).toEqual(["older", "newer"])

    expect(
      titles([
        summary({ id: "b", title: "b", status: "planned", createdAt: "2026-01-01T00:00:00.000Z" }),
        summary({ id: "a", title: "a", status: "planned", createdAt: "2026-01-01T00:00:00.000Z" }),
      ]),
    ).toEqual(["a", "b"])
  })

  it("orders the completed group by completion time descending and puts terminal rows without acceptedAt last", () => {
    const groups = groupIntents([
      summary({
        id: "d1",
        title: "accepted-old",
        status: "accepted",
        acceptedAt: "2026-01-01T00:00:00.000Z",
      }),
      summary({
        id: "d2",
        title: "accepted-new",
        status: "accepted",
        acceptedAt: "2026-01-03T00:00:00.000Z",
      }),
      summary({
        id: "d3",
        title: "rejected-new",
        status: "rejected",
        createdAt: "2026-01-04T00:00:00.000Z",
      }),
      summary({
        id: "d4",
        title: "cancelled-old",
        status: "cancelled",
        createdAt: "2026-01-02T00:00:00.000Z",
      }),
    ])

    expect(groups.done.map((intent) => intent.title)).toEqual([
      "accepted-new",
      "accepted-old",
      "rejected-new",
      "cancelled-old",
    ])
  })

  it("derives the ten dots from the status and the last stage without a live claim on terminal rows", () => {
    const states = (status: IntentStatus, stage: IntentSummary["stage"] = null) =>
      dotsFor(summary({ status, stage }))

    expect(states("draft")).toEqual(dots(0, 0))
    expect(states("clarifying")).toEqual(dots(0, 0))
    expect(states("specified")).toEqual(dots(1, 1))
    expect(states("critiqued")).toEqual(dots(2, 2))
    expect(states("planned")).toEqual(dots(3, null))
    expect(states("building")).toEqual(dots(3, 3))
    expect(states("verifying")).toEqual(dots(7, 7))
    expect(states("awaiting_acceptance")).toEqual(dots(9, 9))
    expect(states("accepted")).toEqual(dots(10, null))
    for (const state of states("accepted")) expect(state).not.toBe("live")
    expect(states("accepted")).toHaveLength(10)

    const rejectedRunning = states("rejected", { kind: "build", status: "running" })
    expect(rejectedRunning).toEqual(dots(3, null))
    const rejectedDone = states("rejected", { kind: "build", status: "succeeded" })
    expect(rejectedDone).toEqual(dots(7, null))
    expect(rejectedDone).not.toContain("live")
    expect(rejectedDone).not.toContain("regressed")

    const cancelledDone = states("cancelled", { kind: "accept", status: "succeeded" })
    expect(cancelledDone).toEqual(dots(9, null))
    expect(states("cancelled", null)).toEqual(dots(0, null))
  })

  it("assigns a dot phase to every stage kind", () => {
    const states = (kind: StageKindValue, status: "running" | "succeeded") =>
      dotsFor(summary({ status: "rejected", stage: { kind, status } }))

    for (const kind of STAGE_KINDS) {
      const doneStates = states(kind, "succeeded")
      expect(doneStates, kind).toEqual(dots(STAGE_DOTS[kind].done, null))
      expect(doneStates, kind).toHaveLength(10)

      const startedStates = states(kind, "running")
      expect(startedStates, kind).toEqual(dots(STAGE_DOTS[kind].before, null))
      expect(startedStates, kind).toHaveLength(10)
    }
  })

  it("matches the title case-insensitively and ignores surrounding whitespace", () => {
    const intent = summary({ title: "Хранить интенты" })
    expect(matchesQuery(intent, "хранить")).toBe(true)
    expect(matchesQuery(intent, "  ИНТЕНТЫ ")).toBe(true)
    expect(matchesQuery(intent, "память")).toBe(false)
    expect(matchesQuery(intent, "   ")).toBe(true)
  })

  it("canonicalizes the search and drops unknown status tokens and old status values", () => {
    expect(parseGroups("done,active,building,queued,active")).toEqual(["active", "queued", "done"])
    expect(parseGroups("building")).toEqual([])
    expect(parseGroups(undefined)).toEqual([])
    expect(groupsParam(["done", "active"])).toBe("active,done")
    expect(groupsParam([])).toBeUndefined()

    expect(
      canonicalSearch({ q: "хранить", status: ["done", "active"], project: "alpha", stage: "build" }),
    ).toBe(`q=${encodeURIComponent("хранить")}&status=active,done&project=alpha&stage=build`)
    expect(canonicalSearch({ status: [] })).toBe("")
    expect(canonicalSearch({ q: "", project: "alpha" })).toBe("project=alpha")
    expect(canonicalSearch({ q: "R&status=done" })).not.toBe(
      canonicalSearch({ q: "R", status: ["done"] }),
    )
  })

  it("includes the author in the canonical search", () => {
    expect(canonicalSearch({ author: "all" })).toBe("author=all")
    expect(canonicalSearch({ author: "00000000-0000-4000-8000-000000000028" })).toBe(
      "author=00000000-0000-4000-8000-000000000028",
    )
    expect(canonicalSearch({ status: ["done"], author: "all" })).toBe("status=done&author=all")
  })

  it("keeps the reveal count per canonical search and starts at eight", () => {
    const key = "q=хранить&status=done"

    expect(readReveal(key)).toBe(REVEAL_INITIAL)
    expect(REVEAL_INITIAL).toBe(8)
    writeReveal(key, 12)
    expect(readReveal(key)).toBe(12)
    expect(readReveal("other")).toBe(8)
    resetReveal(key)
    expect(readReveal(key)).toBe(8)
  })
})
