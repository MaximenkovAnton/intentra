import { existsSync, readFileSync, readdirSync } from "node:fs"
import { resolve } from "node:path"
import { describe, expect, it } from "vitest"
import { INTENT_PANELS } from "./intentScreen"

const webRoot = existsSync(resolve(process.cwd(), "src/pages/IntentShellPage.tsx"))
  ? process.cwd()
  : resolve(process.cwd(), "apps/web")
const repoRoot = resolve(webRoot, "../..")

const read = (relative: string): string => readFileSync(resolve(webRoot, relative), "utf8")
const readRepo = (relative: string): string => readFileSync(resolve(repoRoot, relative), "utf8")

const panelFiles = readdirSync(resolve(webRoot, "src/components/intent/panels"))
  .filter((file) => file.endsWith(".tsx"))
  .map((file) => `src/components/intent/panels/${file}`)

const INTENT_MODULES = [
  "src/pages/IntentShellPage.tsx",
  ...panelFiles,
  "src/components/intent/TaskView.tsx",
]

const FORBIDDEN_IN_INTENT_MODULES: ReadonlyArray<{ name: string; pattern: RegExp }> = [
  { name: "useNotifications", pattern: /useNotifications\b/ },
  { name: "useMarkNotificationRead", pattern: /useMarkNotificationRead\b/ },
  { name: "useWork", pattern: /useWork\b/ },
  { name: "useUnreadCount", pattern: /useUnreadCount\b/ },
  { name: "a direct fetch call", pattern: /\bfetch\(/ },
]

describe("one-screen boundary", () => {
  it("registers every legacy intent path as a redirect to search and no old child component", () => {
    const router = read("src/router.tsx")

    for (const component of [
      "IntentRoutePages",
      "IntentTabs",
      "IntentOfficePage",
      "IntentTaskPage",
      "IntentOverviewTab",
      "IntentContextTab",
      "IntentExecutionTab",
      "IntentAcceptanceTab",
    ]) {
      expect(router, `router registers ${component}`).not.toContain(component)
    }

    const redirects: ReadonlyArray<[string, string]> = [
      ["office", "{}"],
      ["spec", '{ panel: "spec" }'],
      ["critic", '{ panel: "spec" }'],
      ["plan", '{ panel: "plan" }'],
      ["build", '{ panel: "execution" }'],
      ["execution", '{ panel: "execution" }'],
      ["acceptance", '{ panel: "acceptance" }'],
      ["memory", '{ panel: "spec" }'],
      ["context", '{ panel: "spec" }'],
      ["evidence", '{ panel: "acceptance" }'],
    ]

    const childrenStart = router.indexOf("intentRoute.addChildren([")
    const childrenEnd = router.indexOf("])", childrenStart)
    expect(childrenStart, "the intent route registers children").toBeGreaterThan(-1)
    const children = router.slice(childrenStart, childrenEnd)
    expect(children, "no legacy child route renders a component").not.toMatch(/\bcomponent:/)
    for (const [path, search] of redirects) {
      expect(children, `${path} redirects to ${search}`).toContain(
        `intentRedirect("${path}", ${search})`,
      )
    }
    expect(children, "the task path redirects").toContain("intentTaskRedirect")
    expect(router).toMatch(/search: to,/)
    expect(router).toMatch(/search: \{ panel: "execution", task: params\.taskId \}/)
  })

  it("keeps the intent screen, panels and task view free of bell and Work reads", () => {
    for (const relative of INTENT_MODULES) {
      const source = read(relative)
      for (const forbidden of FORBIDDEN_IN_INTENT_MODULES) {
        expect(
          forbidden.pattern.test(source),
          `${relative} imports ${forbidden.name}`,
        ).toBe(false)
      }
    }
  })

  it("covers every panel key in the panel registry", () => {
    const page = read("src/pages/IntentShellPage.tsx")
    const start = page.indexOf("const PANEL_REGISTRY")
    const end = page.indexOf("\nconst ", start + 1)
    expect(start, "the panel registry exists").toBeGreaterThan(-1)
    const registry = page.slice(start, end)

    for (const panel of INTENT_PANELS) {
      expect(registry, `PANEL_REGISTRY covers ${panel}`).toMatch(new RegExp(`\\n  ${panel}:`))
    }
  })

  it("keeps the Journal read-only and on the shared target rule", () => {
    const page = read("src/pages/NotificationsPage.tsx")
    const row = read("src/components/shell/NotificationRow.tsx")

    expect(page, "the Journal page does not mark rows read").not.toMatch(
      /useMarkNotificationRead\b/,
    )
    expect(row, "the Journal row does not mark rows read").not.toMatch(
      /useMarkNotificationRead\b/,
    )
    expect(row, "the row uses the shared target").toMatch(/notificationTargetPath/)
  })

  it("renders the API notification channel with the shared target rule", () => {
    expect(readRepo("apps/api/src/channels/messages.ts")).toMatch(/notificationTargetPath/)
  })

  it("removes every retired intent file", () => {
    const retired = [
      "src/components/TodayEscalationCard.tsx",
      "src/components/intent/EscalationAnswerForm.tsx",
      "src/components/intent/EscalationCard.tsx",
      "src/components/intent/IntentTabs.tsx",
      "src/components/intent/IntentTabs.test.tsx",
      "src/pages/IntentRoutePages.tsx",
      "src/pages/IntentAcceptanceTab.test.tsx",
      "src/pages/IntentAcceptanceTab.tsx",
      "src/pages/IntentContextTab.test.tsx",
      "src/pages/IntentContextTab.tsx",
      "src/pages/IntentExecutionTab.test.tsx",
      "src/pages/IntentExecutionTab.tsx",
      "src/pages/IntentOfficePage.test.tsx",
      "src/pages/IntentOfficePage.tsx",
      "src/pages/IntentOverviewTab.test.tsx",
      "src/pages/IntentOverviewTab.tsx",
      "src/pages/IntentTaskPage.test.tsx",
      "src/pages/IntentTaskPage.tsx",
    ]

    for (const relative of retired) {
      expect(existsSync(resolve(webRoot, relative)), `${relative} is retired`).toBe(false)
    }
  })
})
