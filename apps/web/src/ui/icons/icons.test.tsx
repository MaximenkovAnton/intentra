import { render } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import * as iconSet from "./index"

const iconNames = [
  "MenuIcon",
  "SearchIcon",
  "BellIcon",
  "PlusIcon",
  "ChevronDownIcon",
  "ChevronLeftIcon",
  "ChevronRightIcon",
  "CopyIcon",
  "ArrowRightIcon",
  "XIcon",
  "CheckIcon",
  "AlertIcon",
  "InfoIcon",
  "MemoryIcon",
  "ProjectIcon",
  "RunnerIcon",
  "SettingsIcon",
  "TodayIcon",
  "IntentIcon",
  "NotificationIcon",
  "CommandIcon",
  "SunIcon",
  "MoonIcon",
  "MonitorIcon",
  "SparkIcon",
  "PlayIcon",
  "PauseIcon",
]

describe("icons", () => {
  it("renders the 27-icon set on the 24 grid", () => {
    const exported = iconSet as unknown as Record<string, unknown>
    for (const name of iconNames) {
      expect(typeof exported[name]).toBe("function")
    }

    expect(iconSet.icons).toHaveLength(27)
    expect(new Set(iconSet.icons).size).toBe(27)

    for (const IconComponent of iconSet.icons) {
      const { container, unmount } = render(<IconComponent />)
      const svg = container.querySelector("svg")

      expect(svg).not.toBeNull()
      expect(svg).toHaveAttribute("viewBox", "0 0 24 24")
      expect(svg).toHaveAttribute("stroke", "currentColor")
      expect(svg).toHaveAttribute("stroke-width", "1.7")
      expect(svg).toHaveAttribute("aria-hidden", "true")
      expect(svg?.querySelector("title")).toBeNull()
      expect(svg?.outerHTML).not.toMatch(/#[0-9a-fA-F]{3,8}/)

      unmount()
    }
  })
})
