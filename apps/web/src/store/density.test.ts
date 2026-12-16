import { beforeEach, describe, expect, it, vi } from "vitest"
import {
  DENSITY_STORAGE_KEY,
  applyDensity,
  readStoredDensity,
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
})
