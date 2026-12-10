import { renderHook } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { useVisualViewport } from "./useVisualViewport"

type ViewportStub = {
  height: number
  offsetTop: number
  addEventListener: ReturnType<typeof vi.fn>
  removeEventListener: ReturnType<typeof vi.fn>
}

const installViewport = (height: number, offsetTop: number): ViewportStub => {
  const viewport: ViewportStub = {
    height,
    offsetTop,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }
  vi.stubGlobal("visualViewport", viewport)
  return viewport
}

const root = document.documentElement

afterEach(() => {
  vi.unstubAllGlobals()
  root.style.removeProperty("--visual-viewport-height")
  root.style.removeProperty("--keyboard-inset")
})

describe("useVisualViewport", () => {
  it("writes the visual viewport height and the keyboard inset on resize", () => {
    const viewport = installViewport(400, 0)
    const innerHeight = vi.spyOn(window, "innerHeight", "get").mockReturnValue(700)
    const view = renderHook(() => {
      useVisualViewport()
    })

    expect(root.style.getPropertyValue("--visual-viewport-height")).toBe("400px")
    expect(root.style.getPropertyValue("--keyboard-inset")).toBe("300px")
    expect(viewport.addEventListener).toHaveBeenCalledWith("resize", expect.any(Function))
    expect(viewport.addEventListener).toHaveBeenCalledWith("scroll", expect.any(Function))

    viewport.height = 500
    viewport.offsetTop = 50
    const resize = viewport.addEventListener.mock.calls.find(([event]) => event === "resize")?.[1] as
      | (() => void)
      | undefined
    resize?.()
    expect(root.style.getPropertyValue("--visual-viewport-height")).toBe("500px")
    expect(root.style.getPropertyValue("--keyboard-inset")).toBe("150px")

    view.unmount()
    expect(root.style.getPropertyValue("--visual-viewport-height")).toBe("")
    expect(root.style.getPropertyValue("--keyboard-inset")).toBe("")
    innerHeight.mockRestore()
  })
})
