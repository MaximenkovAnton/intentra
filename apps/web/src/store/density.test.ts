import { beforeEach, describe, expect, it, vi } from "vitest"
import {
  DENSITY_STORAGE_KEY,
  applyDensity,
  readLocalDensity,
  readStoredDensity,
  reconcileDensity,
  setDensity,
  subscribeDensity,
} from "./density"

describe("density preference", () => {
  beforeEach(() => {
    window.localStorage.clear()
    delete document.documentElement.dataset.density
  })

  it("defaults to comfortable and ignores an unknown stored value", () => {
    expect(readStoredDensity()).toBe("comfortable")
    window.localStorage.setItem(DENSITY_STORAGE_KEY, "compact")
    expect(readStoredDensity()).toBe("compact")
    window.localStorage.setItem(DENSITY_STORAGE_KEY, "wide")
    expect(readStoredDensity()).toBe("comfortable")
  })

  it("persists, applies and notifies subscribers", () => {
    const listener = vi.fn()
    const unsubscribe = subscribeDensity(listener)

    setDensity("compact")
    expect(window.localStorage.getItem(DENSITY_STORAGE_KEY)).toBe("compact")
    expect(document.documentElement.dataset.density).toBe("compact")
    expect(listener).toHaveBeenCalledTimes(1)

    unsubscribe()
    setDensity("comfortable")
    expect(listener).toHaveBeenCalledTimes(1)
    expect(document.documentElement.dataset.density).toBe("comfortable")
  })

  it("applies a value directly", () => {
    applyDensity("compact")
    expect(document.documentElement.dataset.density).toBe("compact")
  })

  it("distinguishes a stored value from the default", () => {
    expect(readLocalDensity()).toBeNull()
    window.localStorage.setItem(DENSITY_STORAGE_KEY, "compact")
    expect(readLocalDensity()).toBe("compact")
    window.localStorage.setItem(DENSITY_STORAGE_KEY, "wide")
    expect(readLocalDensity()).toBeNull()
  })

  it.each([
    ["compact", "comfortable", { density: "compact", migrate: false }],
    ["compact", "compact", { density: "compact", migrate: false }],
    ["comfortable", "compact", { density: "compact", migrate: true }],
    ["comfortable", "comfortable", { density: "comfortable", migrate: false }],
    ["comfortable", null, { density: "comfortable", migrate: false }],
    ["compact", null, { density: "compact", migrate: false }],
  ] as const)(
    "reconciles account %s with local %s",
    (account, local, expected) => {
      expect(reconcileDensity(account, local)).toEqual(expected)
    },
  )
})
