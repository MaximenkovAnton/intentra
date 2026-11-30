import { describe, expect, it } from "vitest"
import { formatElapsedClock, formatRelativeTime } from "./time"

describe("time-in-state", () => {
  it("formats the elapsed clock", () => {
    const cases = [
      [0, "00:00"],
      [9000, "00:09"],
      [3599000, "59:59"],
      [3723000, "1:02:03"],
    ] as const
    for (const [milliseconds, expected] of cases) {
      expect(formatElapsedClock(milliseconds)).toBe(expected)
    }
  })

  it("formats the relative time", () => {
    const now = new Date("2026-01-01T12:00:00Z")
    const cases = [
      [0, "сейчас"],
      [30000, "30 сек. назад"],
      [300000, "5 мин. назад"],
      [10800000, "3 ч назад"],
      [172800000, "2 дн. назад"],
    ] as const
    for (const [offset, expected] of cases) {
      const value = new Date(now.getTime() - offset).toISOString()
      expect(formatRelativeTime(value, now, "ru")).toBe(expected)
    }
  })
})
