import { describe, expect, it } from "vitest"
import { intentPrimaryAction } from "./intentScreen"
import type { IntentPrimaryState } from "./intentScreen"

const base: IntentPrimaryState = {
  canAnswer: true,
  canManage: true,
  canStart: false,
  terminal: false,
  paused: false,
  awaitingAcceptance: false,
  stageFailed: false,
  openQuestions: 0,
}

describe("intentPrimaryAction", () => {
  it("answers open questions before any other action", () => {
    expect(
      intentPrimaryAction({ ...base, openQuestions: 2, canStart: true, awaitingAcceptance: true }),
    ).toBe("answer")
  })

  it("accepts when acceptance is ready and the user can manage", () => {
    expect(intentPrimaryAction({ ...base, awaitingAcceptance: true })).toBe("accept")
    expect(
      intentPrimaryAction({ ...base, awaitingAcceptance: true, canManage: false }),
    ).toBe("pause")
  })

  it("starts, pauses, resumes and retries from the state", () => {
    expect(intentPrimaryAction({ ...base, canStart: true })).toBe("start")
    expect(intentPrimaryAction(base)).toBe("pause")
    expect(intentPrimaryAction({ ...base, paused: true })).toBe("resume")
    expect(intentPrimaryAction({ ...base, stageFailed: true })).toBe("retry")
  })

  it("has no primary action for terminal intents and viewers", () => {
    expect(intentPrimaryAction({ ...base, terminal: true })).toBeNull()
    expect(intentPrimaryAction({ ...base, canAnswer: false, canManage: false })).toBeNull()
  })
})
