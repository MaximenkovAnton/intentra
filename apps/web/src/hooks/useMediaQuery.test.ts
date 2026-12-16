import { act, renderHook } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { useMediaQuery } from "./useMediaQuery"

afterEach(() => {
  vi.restoreAllMocks()
})

describe("useMediaQuery", () => {
  it("reads the initial query and follows change events", () => {
    let matches = false
    const listeners = new Set<() => void>()
    const mediaQuery = {
      get matches() {
        return matches
      },
      media: "(max-width: 767px)",
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: (_type: string, listener: () => void) => {
        listeners.add(listener)
      },
      removeEventListener: (_type: string, listener: () => void) => {
        listeners.delete(listener)
      },
      dispatchEvent: () => false,
    } as unknown as MediaQueryList
    vi.spyOn(window, "matchMedia").mockReturnValue(mediaQuery)

    const { result, unmount } = renderHook(() => useMediaQuery("(max-width: 767px)"))
    expect(result.current).toBe(false)

    matches = true
    act(() => {
      for (const listener of listeners) listener()
    })
    expect(result.current).toBe(true)

    unmount()
    expect(listeners.size).toBe(0)
  })
})
