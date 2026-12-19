import { describe, expect, it } from "vitest"
import { STAGE_KINDS } from "../api/types"
import type { IntentStatus, IntentSummary, StageKindValue } from "../api/types"
import { dotsFor, groupOf } from "./intentList"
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
  pausedAt: null,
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
  it.each(STATUS_GROUPS)("maps %s to %s", (status, group) => {
    expect(groupOf(status)).toBe(group)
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

  it.each(STAGE_KINDS)("assigns a dot phase to the %s stage kind", (kind) => {
    const states = (status: "running" | "succeeded") =>
      dotsFor(summary({ status: "rejected", stage: { kind, status } }))

    expect(states("succeeded")).toEqual(dots(STAGE_DOTS[kind].done, null))
    expect(states("running")).toEqual(dots(STAGE_DOTS[kind].before, null))
    expect(states("running")).toHaveLength(10)
  })
})
