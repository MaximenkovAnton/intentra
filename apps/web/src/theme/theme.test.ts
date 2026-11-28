import { act, render, screen } from "@testing-library/react"
import { createElement } from "react"
import { describe, expect, it, vi } from "vitest"
import { ThemeProvider, useTheme } from "./ThemeProvider"
import {
  applyTheme,
  readStoredMode,
  resolveTheme,
  THEME_COLORS,
  THEME_STORAGE_KEY,
} from "./theme"

type MediaListener = (event: { matches: boolean; media: string }) => void

const installMatchMedia = (initialDark: boolean) => {
  let dark = initialDark
  const media = { media: "(prefers-color-scheme: dark)" }
  const listeners = new Set<MediaListener>()
  const query = {
    get matches(): boolean {
      return dark
    },
    media: media.media,
    addEventListener: (_type: string, listener: MediaListener): void => {
      listeners.add(listener)
    },
    removeEventListener: (_type: string, listener: MediaListener): void => {
      listeners.delete(listener)
    },
  }
  vi.stubGlobal("matchMedia", () => query)
  return {
    setDark(next: boolean): void {
      dark = next
      for (const listener of listeners) listener({ matches: next, media: media.media })
    },
  }
}

const Probe = () => {
  const { mode, resolvedTheme } = useTheme()
  return createElement("span", { "data-testid": "probe" }, `${mode}:${resolvedTheme}`)
}

const ThemeTree = () => createElement(ThemeProvider, null, createElement(Probe))

describe("theme", () => {
  it("defaults to dark and follows matchMedia for system", () => {
    installMatchMedia(false)
    window.localStorage.removeItem(THEME_STORAGE_KEY)

    expect(THEME_STORAGE_KEY).toBe("intentra.theme")
    expect(readStoredMode()).toBeNull()

    const first = render(createElement(ThemeTree))
    expect(screen.getByTestId("probe")).toHaveTextContent("dark:dark")
    expect(document.documentElement.dataset.theme).toBe("dark")
    first.unmount()

    window.localStorage.setItem(THEME_STORAGE_KEY, "system")
    expect(readStoredMode()).toBe("system")
    expect(resolveTheme("system")).toBe("light")

    const media = installMatchMedia(true)
    expect(resolveTheme("system")).toBe("dark")

    render(createElement(ThemeTree))
    expect(screen.getByTestId("probe")).toHaveTextContent("system:dark")
    expect(document.documentElement.dataset.theme).toBe("dark")

    act(() => media.setDark(false))
    expect(screen.getByTestId("probe")).toHaveTextContent("system:light")
    expect(document.documentElement.dataset.theme).toBe("light")
  })

  it("stores the three modes verbatim", () => {
    installMatchMedia(true)

    window.localStorage.setItem(THEME_STORAGE_KEY, "light")
    expect(readStoredMode()).toBe("light")
    expect(resolveTheme("light")).toBe("light")
    expect(resolveTheme("dark")).toBe("dark")

    window.localStorage.setItem(THEME_STORAGE_KEY, "unexpected")
    expect(readStoredMode()).toBeNull()
  })

  it("writes the resolved theme into the theme-color meta", () => {
    const meta = document.createElement("meta")
    meta.setAttribute("name", "theme-color")
    meta.setAttribute("content", THEME_COLORS.dark)
    document.head.append(meta)

    applyTheme("light")
    expect(meta.getAttribute("content")).toBe("#F5F8FA")
    applyTheme("dark")
    expect(meta.getAttribute("content")).toBe("#05070A")
    expect(THEME_COLORS).toEqual({ light: "#F5F8FA", dark: "#05070A" })
    meta.remove()
  })
})
