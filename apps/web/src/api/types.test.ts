import { StageKindSchema } from "@intentra/contracts"
import { describe, expect, it } from "vitest"
import { STAGE_KINDS } from "./types"

const CONTRACT_STAGE_KINDS = [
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
] as const

describe("api types", () => {
  it("lists the thirteen contract stage kinds in STAGE_KINDS", () => {
    expect(StageKindSchema.options).toEqual([...CONTRACT_STAGE_KINDS])
    expect(STAGE_KINDS).toEqual(StageKindSchema.options)
  })
})
