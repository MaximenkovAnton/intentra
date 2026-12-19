import { existsSync, readFileSync } from "node:fs"
import { resolve } from "node:path"
import { describe, expect, it } from "vitest"

const stylesDir = resolve(process.cwd(), "src/styles")
const tokensCss = readFileSync(resolve(stylesDir, "tokens.css"), "utf8")
const legacyMarker = "/* legacy compatibility */"
const legacyMarkerIndex = tokensCss.indexOf(legacyMarker)
const baseCss = legacyMarkerIndex === -1 ? tokensCss : tokensCss.slice(0, legacyMarkerIndex)

type Rule = { selector: string; body: string; declarations: Map<string, string> }

const parseRules = (css: string): Rule[] => {
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, "")
  const rules: Rule[] = []
  const pattern = /([^{}]+)\{([^{}]*)\}/g
  let match = pattern.exec(clean)
  while (match !== null) {
    const selector = (match[1] ?? "").trim().replace(/\s+/g, " ")
    const body = (match[2] ?? "").trim()
    const declarations = new Map<string, string>()
    for (const declaration of body.split(";")) {
      const separator = declaration.indexOf(":")
      if (separator === -1) continue
      const name = declaration.slice(0, separator).trim()
      const value = declaration.slice(separator + 1).trim()
      if (name !== "") declarations.set(name, value)
    }
    rules.push({ selector, body, declarations })
    match = pattern.exec(clean)
  }
  return rules
}

const baseRules = parseRules(baseCss)
const lightRule = (() => {
  const rule = baseRules.find((candidate) => candidate.selector.includes(':root, [data-theme="light"]'))
  if (rule === undefined) throw new Error("missing light colour layer")
  return rule
})()
const darkRule = (() => {
  const rule = baseRules.find((candidate) => candidate.selector === '[data-theme="dark"]')
  if (rule === undefined) throw new Error("missing dark colour layer")
  return rule
})()

const colorEntries = (rule: Rule): [string, string][] =>
  [...rule.declarations.entries()].filter(([name]) => name.startsWith("--color-"))

const colorMap = (rule: Rule): Map<string, string> => new Map(colorEntries(rule))

const expectedLightColors: Record<string, string> = {
  "--color-bg": "#E7EDF1",
  "--color-bg-elevated": "#EEF3F6",
  "--color-surface": "#F7F9FA",
  "--color-surface-muted": "#DEE6EC",
  "--color-surface-hover": "#D5E0E7",
  "--color-surface-glass": "#F7F9FAB8",
  "--color-border": "#C5D1DA",
  "--color-border-strong": "#6F8492",
  "--color-text": "#17232B",
  "--color-text-muted": "#465A68",
  "--color-text-faint": "#526875",
  "--color-accent": "#0C8F72",
  "--color-accent-strong": "#0A6C55",
  "--color-accent-contrast": "#04120E",
  "--color-info": "#0B5F86",
  "--color-memory": "#5B3FBF",
  "--color-warning": "#8A5200",
  "--color-danger": "#A4261D",
  "--color-success": "#0B6B4A",
  "--color-focus": "#0A6C55",
  "--color-overlay": "#0C16208C",
}

const expectedDarkColors: Record<string, string> = {
  "--color-bg": "#05070A",
  "--color-bg-elevated": "#090D12",
  "--color-surface": "#0E131A",
  "--color-surface-muted": "#141B24",
  "--color-surface-hover": "#1A2026",
  "--color-surface-glass": "#FFFFFF0D",
  "--color-border": "#FFFFFF17",
  "--color-border-strong": "#FFFFFF5C",
  "--color-text": "#E8EEF5",
  "--color-text-muted": "#A6B3C2",
  "--color-text-faint": "#7C8B9C",
  "--color-accent": "#4FF0C2",
  "--color-accent-strong": "#1FCBA0",
  "--color-info": "#56D8F2",
  "--color-memory": "#A995FF",
  "--color-warning": "#F2B35E",
  "--color-danger": "#FF7C90",
  "--color-success": "#4FF0C2",
  "--color-focus": "#4FF0C2",
  "--color-overlay": "#000000A6",
}

type Rgba = { r: number; g: number; b: number; a: number }

const parseColor = (value: string): Rgba => {
  const match = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(value.trim())
  if (match === null) throw new Error(`unsupported colour value: ${value}`)
  const digits = match[1] ?? ""
  const alphaDigits = match[2]
  return {
    r: Number.parseInt(digits.slice(0, 2), 16),
    g: Number.parseInt(digits.slice(2, 4), 16),
    b: Number.parseInt(digits.slice(4, 6), 16),
    a: alphaDigits === undefined ? 1 : Number.parseInt(alphaDigits, 16) / 255,
  }
}

const composite = (foreground: Rgba, background: Rgba): Rgba => ({
  r: foreground.r * foreground.a + background.r * (1 - foreground.a),
  g: foreground.g * foreground.a + background.g * (1 - foreground.a),
  b: foreground.b * foreground.a + background.b * (1 - foreground.a),
  a: 1,
})

const channelLuminance = (value: number): number => {
  const scaled = value / 255
  return scaled <= 0.03928 ? scaled / 12.92 : ((scaled + 0.055) / 1.055) ** 2.4
}

const luminance = (color: Rgba): number =>
  0.2126 * channelLuminance(color.r) + 0.7152 * channelLuminance(color.g) + 0.0722 * channelLuminance(color.b)

const contrast = (foreground: Rgba, background: Rgba): number => {
  const brighter = Math.max(luminance(foreground), luminance(background))
  const darker = Math.min(luminance(foreground), luminance(background))
  return (brighter + 0.05) / (darker + 0.05)
}

const tokenValue = (map: Map<string, string>, name: string): string => {
  const value = map.get(`--color-${name}`)
  if (value === undefined) throw new Error(`missing token --color-${name}`)
  return value
}

const pairContrast = (map: Map<string, string>, foregroundName: string, backgroundName: string): number => {
  const backgroundToken = parseColor(tokenValue(map, backgroundName))
  const background =
    backgroundToken.a < 1 ? composite(backgroundToken, parseColor(tokenValue(map, "bg"))) : backgroundToken
  const foregroundToken = parseColor(tokenValue(map, foregroundName))
  const foreground = foregroundToken.a < 1 ? composite(foregroundToken, background) : foregroundToken
  return contrast(foreground, background)
}

type Pair = {
  foreground: string
  background: string
  threshold: number
  usage: string
  documentedLight?: number
  rule?: string
}

const pairs: Pair[] = [
  { foreground: "text", background: "bg", threshold: 4.5, usage: "body text on the canvas" },
  { foreground: "text-muted", background: "bg", threshold: 4.5, usage: "secondary text on the canvas" },
  { foreground: "text", background: "surface", threshold: 4.5, usage: "body text on cards" },
  { foreground: "text-faint", background: "bg", threshold: 4.5, usage: "tertiary labels" },
  { foreground: "accent-contrast", background: "accent", threshold: 4.5, usage: "label on the mint fill" },
  { foreground: "accent-strong", background: "surface", threshold: 4.5, usage: "links and active labels" },
  { foreground: "accent-strong", background: "surface-muted", threshold: 4.5, usage: "active nav, tab indicator, progress fill" },
  { foreground: "danger", background: "bg", threshold: 4.5, usage: "danger text" },
  { foreground: "warning", background: "bg", threshold: 4.5, usage: "warning text" },
  { foreground: "info", background: "bg", threshold: 4.5, usage: "info text" },
  { foreground: "memory", background: "bg", threshold: 4.5, usage: "memory text" },
  { foreground: "success", background: "bg", threshold: 4.5, usage: "success text" },
  { foreground: "focus", background: "bg", threshold: 3, usage: "focus ring on the canvas" },
  { foreground: "focus", background: "surface-muted", threshold: 3, usage: "focus ring on muted fills" },
  { foreground: "accent", background: "surface", threshold: 3, usage: "accent ring, dot and fill" },
  { foreground: "border-strong", background: "surface", threshold: 3, usage: "control borders" },
  { foreground: "text-muted", background: "surface-muted", threshold: 4.5, usage: "neutral badge on a tinted card" },
  { foreground: "text", background: "surface-muted", threshold: 4.5, usage: "active navigation label" },
  { foreground: "text-faint", background: "surface-muted", threshold: 4.5, usage: "tertiary labels on muted fills" },
  { foreground: "border-strong", background: "surface-muted", threshold: 3, usage: "skeleton and track outline" },
  { foreground: "accent", background: "bg", threshold: 3, usage: "accent ring, dot and fill on the canvas" },
  { foreground: "text-muted", background: "surface-glass", threshold: 4.5, usage: "metadata on glass over the canvas" },
  { foreground: "text-faint", background: "surface-glass", threshold: 4.5, usage: "service labels on glass over the canvas" },
  {
    foreground: "border",
    background: "surface",
    threshold: 3,
    usage: "decorative hairline",
    documentedLight: 1.47,
    rule: "decorative only; every control border uses --color-border-strong",
  },
  {
    foreground: "accent",
    background: "surface",
    threshold: 4.5,
    usage: "accent used as text",
    documentedLight: 3.83,
    rule: "never as text: use --color-accent-strong on --color-surface",
  },
  {
    foreground: "accent",
    background: "surface-muted",
    threshold: 4.5,
    usage: "accent used as text on muted fills",
    documentedLight: 3.21,
    rule: "never as text: use --color-accent-strong on --color-surface-muted",
  },
]

describe("tokens.css", () => {
  it("defines the 21 light and 20 dark colour values", () => {
    const lightNames = colorEntries(lightRule)
      .map(([name]) => name)
      .filter((name) => name !== "--color-orb-highlight")
      .sort()
    expect(lightNames).toHaveLength(21)
    expect(lightNames).toEqual(Object.keys(expectedLightColors).sort())
    for (const [name, value] of Object.entries(expectedLightColors)) {
      expect(lightRule.declarations.get(name), name).toBe(value)
    }
    expect(lightRule.declarations.get("--color-orb-highlight")).toBe("#FFFFFFF2")

    const darkEntries = colorEntries(darkRule)
    expect(darkEntries).toHaveLength(20)
    expect(darkEntries.map(([name]) => name).sort()).toEqual(Object.keys(expectedDarkColors).sort())
    for (const [name, value] of Object.entries(expectedDarkColors)) {
      expect(darkRule.declarations.get(name), name).toBe(value)
    }
    expect(darkRule.declarations.has("--color-accent-contrast")).toBe(false)
    expect(lightRule.declarations.get("--color-accent-contrast")).toBe("#04120E")

    expect(lightRule.declarations.get("color-scheme")).toBe("light")
    expect(darkRule.declarations.get("color-scheme")).toBe("dark")
    expect(tokensCss).not.toMatch(/--[a-z0-9-]*-dark\s*:/)
  })

  it("computes all 26 AA pairs and enforces the three exclusions", () => {
    expect(pairs).toHaveLength(26)
    const light = colorMap(lightRule)
    const dark = new Map([...colorMap(lightRule), ...colorMap(darkRule)])
    const documented = pairs.filter((pair) => pair.documentedLight !== undefined)
    expect(documented).toHaveLength(3)
    expect(
      documented
        .map((pair) => pair.documentedLight ?? 0)
        .sort((left, right) => right - left),
    ).toEqual([3.83, 3.21, 1.47])

    for (const pair of pairs) {
      if (pair.documentedLight !== undefined) continue
      for (const [themeName, map] of [
        ["light", light],
        ["dark", dark],
      ] as const) {
        const ratio = pairContrast(map, pair.foreground, pair.background)
        expect(
          ratio,
          `${themeName} ${pair.foreground}/${pair.background} (${pair.threshold}): ${pair.usage}`,
        ).toBeGreaterThanOrEqual(pair.threshold)
      }
    }

    for (const pair of documented) {
      const ratio = pairContrast(light, pair.foreground, pair.background)
      expect(Math.abs(ratio - (pair.documentedLight ?? 0))).toBeLessThanOrEqual(0.01)
    }
    const rules = documented.map((pair) => pair.rule ?? "").join(" ")
    expect(rules).toContain("--color-accent-strong")
    expect(rules).toContain("--color-border-strong")

    const primitivesPath = resolve(stylesDir, "primitives.css")
    expect(existsSync(primitivesPath), "src/styles/primitives.css is created by the lead").toBe(true)
    const primitivesCss = readFileSync(primitivesPath, "utf8")
    const prohibitedAccentText = "color: var(--color-accent)"
    expect(primitivesCss).not.toContain(prohibitedAccentText)
    expect(primitivesCss).not.toMatch(/color\s*:\s*var\(--color-accent\)/)
    const controlRules = parseRules(primitivesCss).filter((rule) =>
      /\.p-(input|select|textarea)\b/.test(rule.selector),
    )
    expect(controlRules.length).toBeGreaterThan(0)
    for (const rule of controlRules) {
      expect(rule.body, rule.selector).not.toContain("var(--color-border)")
    }
    expect(controlRules.some((rule) => rule.body.includes("var(--color-border-strong)"))).toBe(true)
  })

  it("exposes the type, radius, spacing, motion and elevation scales", () => {
    expect(lightRule.declarations.get("--font-family-sans")).toContain("Inter")
    expect(lightRule.declarations.get("--font-family-mono")).toContain("JetBrains Mono")

    const roles: Record<string, [string, string, string, string]> = {
      display: ["48px", "700", "1.05", "-0.03em"],
      h1: ["32px", "600", "1.15", "-0.025em"],
      h2: ["24px", "600", "1.25", "-0.02em"],
      h3: ["18px", "600", "1.35", "-0.01em"],
      body: ["15px", "400", "1.55", "0"],
      "body-sm": ["13px", "400", "1.5", "0"],
      label: ["11px", "600", "1.3", "0.04em"],
      "mono-sm": ["12px", "400", "1.4", "0"],
    }
    for (const [role, [size, weight, line, tracking]] of Object.entries(roles)) {
      expect(lightRule.declarations.get(`--font-${role}-size`), `${role} size`).toBe(size)
      expect(lightRule.declarations.get(`--font-${role}-weight`), `${role} weight`).toBe(weight)
      expect(lightRule.declarations.get(`--font-${role}-line`), `${role} line`).toBe(line)
      expect(lightRule.declarations.get(`--font-${role}-tracking`), `${role} tracking`).toBe(tracking)
    }

    const radii: Record<string, string> = {
      xs: "6px",
      sm: "10px",
      md: "14px",
      lg: "18px",
      xl: "24px",
      full: "999px",
    }
    for (const [name, value] of Object.entries(radii)) {
      expect(lightRule.declarations.get(`--radius-${name}`), name).toBe(value)
    }

    const spacing = ["4px", "8px", "12px", "16px", "24px", "32px", "48px", "64px"]
    spacing.forEach((value, index) => {
      expect(lightRule.declarations.get(`--space-${index + 1}`), `space-${index + 1}`).toBe(value)
    })

    const durations: Record<string, string> = {
      fast: "120ms",
      base: "200ms",
      slow: "320ms",
      route: "160ms",
      shimmer: "2400ms",
      "pulse-live": "3100ms",
      "pulse-wait": "3600ms",
      "pulse-memory": "3800ms",
      orb: "4400ms",
    }
    for (const [name, value] of Object.entries(durations)) {
      expect(lightRule.declarations.get(`--duration-${name}`), name).toBe(value)
    }
    expect(lightRule.declarations.get("--duration-current")).toBe("3100ms")
    expect(lightRule.declarations.get("--ease-standard")).toBe("cubic-bezier(.2,.7,.3,1)")
    expect(lightRule.declarations.get("--ease-enter")).toBe("cubic-bezier(.16,1,.3,1)")
    expect(lightRule.declarations.get("--ease-linear")).toBe("linear")

    const layout: Record<string, string> = {
      "--sidebar-width": "240px",
      "--rail-width": "72px",
      "--top-bar-height": "56px",
      "--bottom-bar-height": "64px",
      "--bottom-bar-height-safe": "84px",
      "--bottom-bar-safe-inset": "20px",
      "--bottom-bar-safe": "env(safe-area-inset-bottom, 20px)",
      "--touch-target": "44px",
      "--page-gutter-desktop": "40px",
      "--page-gutter-tablet": "24px",
      "--page-gutter-mobile": "16px",
      "--aside-width": "360px",
      "--workspace-switcher-width": "360px",
      "--back-row-height": "56px",
      "--sticky-action-height": "52px",
      "--panel-width": "760px",
      "--dialog-sm": "400px",
      "--dialog-md": "560px",
      "--sheet-max-width": "560px",
      "--sheet-side-width": "480px",
      "--content-max-width": "1200px",
      "--keyboard-inset": "0px",
      "--visual-viewport-height": "100dvh",
      "--logo-lockup-width": "214px",
      "--logo-lockup-height": "54px",
      "--logo-lockup-width-sm": "160px",
      "--logo-lockup-height-sm": "40px",
      "--logo-mark-size": "32px",
      "--logo-mark-size-sm": "28px",
      "--layer-content": "0",
      "--layer-sticky": "10",
      "--layer-popover": "15",
      "--layer-scrim": "20",
      "--layer-sheet": "21",
      "--layer-dialog": "30",
      "--layer-toast": "40",
      "--layer-panel": "45",
      "--layer-palette": "50",
      "--layer-tooltip": "60",
      "--layer-top-overlay": "109",
      "--layer-top-dialog": "110",
    }
    for (const [name, value] of Object.entries(layout)) {
      expect(lightRule.declarations.get(name), name).toBe(value)
    }

    const lightElevation: Record<string, string> = {
      "--shadow-1": "0 1px 2px rgba(12,22,32,.06), 0 8px 24px -18px rgba(12,22,32,.28)",
      "--shadow-2": "0 2px 4px rgba(12,22,32,.08), 0 24px 64px -24px rgba(12,22,32,.35)",
      "--glow-live": "0 0 40px -24px rgba(14,159,126,.35)",
    }
    for (const [name, value] of Object.entries(lightElevation)) {
      expect(lightRule.declarations.get(name), name).toBe(value)
    }

    const darkElevation: Record<string, string> = {
      "--shadow-1-dark": "inset 0 1px 0 rgba(255,255,255,.04), 0 24px 48px -44px rgba(0,0,0,.9)",
      "--shadow-2-dark": "0 40px 120px -32px rgba(0,0,0,.9), inset 0 1px 0 rgba(255,255,255,.06)",
      "--glow-live-dark": "0 0 60px -30px rgba(79,240,194,.45)",
    }
    const darkElevationDeclarations = [...darkRule.declarations.keys()].filter((name) =>
      /^--(shadow|glow)-/.test(name),
    )
    expect(darkElevationDeclarations).toHaveLength(3)
    for (const [designName, value] of Object.entries(darkElevation)) {
      expect(tokensCss).not.toContain(designName)
      expect(darkRule.declarations.get(designName.replace(/-dark$/, "")), designName).toBe(value)
    }

    expect(tokensCss).toContain("--color-orb-highlight: #FFFFFFF2")
  })

  it("keeps the landing on the shared type roles", () => {
    for (const name of [
      "--font-hero-size",
      "--font-hero-line",
      "--font-hero-tracking",
      "--font-section-size",
      "--font-section-line",
      "--font-section-tracking",
      "--font-lede-size",
    ]) {
      expect(lightRule.declarations.has(name), name).toBe(false)
    }
  })

  it("applies the light primary override from accent-strong", () => {
    const primitivesCss = readFileSync(resolve(stylesDir, "primitives.css"), "utf8")
    const lightPrimary = parseRules(primitivesCss).find((rule) =>
      rule.selector.includes('[data-theme="light"] .p-button--primary'),
    )
    expect(lightPrimary, "missing [data-theme=\"light\"] .p-button--primary").toBeDefined()
    expect(lightPrimary?.body).toContain("var(--color-accent-strong)")
    expect(lightPrimary?.body).toContain("var(--color-surface)")
    expect(lightPrimary?.body).not.toContain("var(--color-accent-contrast)")
  })
})
