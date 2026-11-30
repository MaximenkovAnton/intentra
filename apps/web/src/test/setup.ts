import "@testing-library/jest-dom/vitest"
import { cleanup, configure } from "@testing-library/react"
import { afterEach, vi } from "vitest"
import { installFetchRouter, resetApiMock } from "./apiMock"

configure({ asyncUtilTimeout: 5000 })

class RelativeRequest extends Request {
  constructor(input: RequestInfo | URL, init?: RequestInit) {
    if (typeof input === "string" && input.startsWith("/")) {
      super(new URL(input, window.location.origin), init)
      return
    }
    super(input, init)
  }
}

vi.stubGlobal("Request", RelativeRequest)
vi.stubGlobal("scrollTo", vi.fn())
installFetchRouter()

class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

vi.stubGlobal("ResizeObserver", ResizeObserverStub)

const createMediaQueryList = (query: string): MediaQueryList =>
  ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  }) as MediaQueryList

if (typeof window.matchMedia !== "function") {
  window.matchMedia = (query: string): MediaQueryList => createMediaQueryList(query)
}

afterEach(() => {
  cleanup()
  resetApiMock()
  window.localStorage.clear()
  document.documentElement.removeAttribute("data-theme")
  document.documentElement.removeAttribute("data-motion")
})
