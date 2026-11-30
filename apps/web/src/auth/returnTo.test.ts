import { describe, expect, it } from "vitest"
import { DEFAULT_RETURN_TO, sanitizeReturnTo } from "./returnTo"

const overLimit = `/${"a".repeat(500)}`
const atLimit = `/${"a".repeat(499)}`

const cases: ReadonlyArray<{ candidate: string | null | undefined; expected: string }> = [
  { candidate: undefined, expected: DEFAULT_RETURN_TO },
  { candidate: null, expected: DEFAULT_RETURN_TO },
  { candidate: "", expected: DEFAULT_RETURN_TO },
  { candidate: "intents", expected: DEFAULT_RETURN_TO },
  { candidate: "//evil.example", expected: DEFAULT_RETURN_TO },
  { candidate: "https://evil.example", expected: DEFAULT_RETURN_TO },
  { candidate: "/\\evil.example", expected: DEFAULT_RETURN_TO },
  { candidate: overLimit, expected: DEFAULT_RETURN_TO },
  { candidate: atLimit, expected: atLimit },
  { candidate: "/intents/abc?project=alpha", expected: "/intents/abc?project=alpha" },
  { candidate: "/today", expected: "/today" },
  { candidate: "/overview", expected: "/overview" },
  { candidate: "/projects/alpha#members", expected: "/projects/alpha#members" },
]

describe("sanitizeReturnTo", () => {
  it("accepts one-slash same-origin paths up to 500 characters", () => {
    expect(DEFAULT_RETURN_TO).toBe("/overview")
    for (const { candidate, expected } of cases) {
      expect(sanitizeReturnTo(candidate), String(candidate)).toBe(expected)
    }
    expect(atLimit).toHaveLength(500)
    expect(overLimit).toHaveLength(501)
    expect(sanitizeReturnTo(atLimit)).toBe(atLimit)
    expect(sanitizeReturnTo(overLimit)).toBe(DEFAULT_RETURN_TO)
  })
})
