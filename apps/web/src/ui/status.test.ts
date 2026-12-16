import { describe, expect, it } from "vitest"
import { intentTone, pausedTone, runnerUpdateStatus } from "./status"
import type { RunnerUpdateStatus } from "./status"

type UpdateEvent = {
  fromVersion: string
  toVersion: string
  status: "applied" | "rolled_back" | "failed"
  reason: string | null
  createdAt: string
}

const lastUpdate = (status: UpdateEvent["status"]): UpdateEvent => ({
  fromVersion: "0.1.0",
  toVersion: "0.2.0",
  status,
  reason: null,
  createdAt: "2026-11-20T10:00:00.000Z",
})

const cases: Array<{
  name: string
  updateAvailable: boolean
  lastUpdate: UpdateEvent | null
  expected: RunnerUpdateStatus
}> = [
  { name: "actual when no release is offered because auto-update is off", updateAvailable: false, lastUpdate: null, expected: "actual" },
  { name: "available before any event", updateAvailable: true, lastUpdate: null, expected: "available" },
  { name: "updated after an applied event", updateAvailable: false, lastUpdate: lastUpdate("applied"), expected: "updated" },
  { name: "updated after an applied event even if a newer release exists", updateAvailable: true, lastUpdate: lastUpdate("applied"), expected: "updated" },
  { name: "rolled_back after a rollback event", updateAvailable: true, lastUpdate: lastUpdate("rolled_back"), expected: "rolled_back" },
  { name: "rolled_back stays visible when no release is offered", updateAvailable: false, lastUpdate: lastUpdate("rolled_back"), expected: "rolled_back" },
  { name: "failed after a failed event", updateAvailable: true, lastUpdate: lastUpdate("failed"), expected: "failed" },
  { name: "failed stays visible when no release is offered", updateAvailable: false, lastUpdate: lastUpdate("failed"), expected: "failed" },
]

describe("runner update status", () => {
  it.each(cases)("$name", ({ updateAvailable, lastUpdate: event, expected }) => {
    expect(runnerUpdateStatus({ updateAvailable, lastUpdate: event })).toBe(expected)
  })
})

describe("intent pause tone", () => {
  it("keeps paused and running intents on the idle tone", () => {
    expect(pausedTone(null)).toBe("neutral")
    expect(pausedTone("2026-12-08T10:00:00.000Z")).toBe("neutral")
  })
})

describe("intent status tone", () => {
  it.each([
    ["building", "live"],
    ["verifying", "info"],
    ["planned", "info"],
    ["awaiting_acceptance", "warning"],
    ["clarifying", "warning"],
    ["accepted", "success"],
    ["rejected", "danger"],
    ["cancelled", "neutral"],
    ["dropped", "neutral"],
    ["draft", "neutral"],
  ] as const)("maps %s to the contract tone %s", (status, expected) => {
    expect(intentTone(status)).toBe(expected)
  })
})
