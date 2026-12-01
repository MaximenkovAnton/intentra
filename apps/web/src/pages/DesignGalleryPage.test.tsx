import { render, screen } from "@testing-library/react"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { DesignGalleryPage } from "./DesignGalleryPage"

const mediaQueryList = {
  matches: false,
  media: "",
  onchange: null,
  addListener: vi.fn(),
  removeListener: vi.fn(),
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
  dispatchEvent: vi.fn(),
}

const sectionNames = [
  "avatar",
  "badge",
  "banner",
  "breadcrumbs",
  "button",
  "card",
  "checkbox",
  "code-chip",
  "data-table",
  "dialog",
  "empty-state",
  "input",
  "intent-row",
  "list-row",
  "listbox",
  "menu",
  "popover",
  "progress-bar",
  "progress-dots",
  "radio",
  "sheet",
  "skeleton",
  "stage-rail",
  "status-dot",
  "switch",
  "tabs",
  "textarea",
  "toast",
  "tooltip",
  "week-pulse",
].sort()

describe("DesignGalleryPage", () => {
  beforeEach(() => {
    vi.stubGlobal("matchMedia", vi.fn(() => mediaQueryList))
  })

  it("renders every primitive, state, theme and viewport mode", () => {
    render(<DesignGalleryPage />)

    expect(document.querySelector("[data-design-gallery]")).not.toBeNull()
    expect(screen.getByRole("heading", { level: 1, name: "Pulse design gallery" })).toBeInTheDocument()

    const sections = Array.from(document.querySelectorAll("[data-design-section]"))
    expect(sections).toHaveLength(30)
    const names = sections.map((section) => section.getAttribute("data-design-section")).sort()
    expect(names).toEqual(sectionNames)
    expect(names).toContain("listbox")
    expect(names).not.toContain("select")
    for (const primitive of ["progress-dots", "code-chip", "breadcrumbs", "intent-row"]) {
      expect(names).toContain(primitive)
    }

    for (const section of sections) {
      expect(section.querySelectorAll("[data-state]").length).toBeGreaterThan(0)
    }

    for (const state of ["default", "hover", "active", "focus", "disabled", "loading"]) {
      expect(
        document.querySelectorAll(`[data-state="${state}"]`).length,
        `missing state ${state}`,
      ).toBeGreaterThan(0)
    }

    expect(document.querySelectorAll('[data-theme="light"]').length).toBeGreaterThan(0)
    expect(document.querySelectorAll('[data-theme="dark"]').length).toBeGreaterThan(0)
    expect(document.querySelector('[data-viewport="390"]')).not.toBeNull()
    expect(document.querySelector('[data-viewport="768"]')).not.toBeNull()
    expect(document.querySelector('[data-viewport="1200"]')).not.toBeNull()

    expect(screen.getAllByRole("button", { name: "Создать интент" }).length).toBeGreaterThan(0)
    expect(document.querySelectorAll("table").length).toBeGreaterThanOrEqual(2)
    expect(screen.getAllByRole("progressbar").length).toBeGreaterThanOrEqual(2)
    expect(document.querySelectorAll(".p-badge").length).toBeGreaterThanOrEqual(6)
  })

  it("guards the route and the gallery import behind DEV", () => {
    const routerSource = readFileSync(resolve(process.cwd(), "src/router.tsx"), "utf8")

    expect(routerSource).toContain("import.meta.env.DEV")
    expect(routerSource).toContain("lazyRouteComponent")
    expect(routerSource).toContain('import("./pages/DesignGalleryPage")')
    expect(routerSource).toContain('"DesignGalleryPage"')
    expect(routerSource).toMatch(/import\.meta\.env\.DEV[\s\S]*?import\("\.\/pages\/DesignGalleryPage"\)/)
  })
})
