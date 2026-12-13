import { existsSync, readFileSync, readdirSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { describe, expect, it } from "vitest"

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..")
const capabilitiesDir = join(repoRoot, "docs", "capabilities")
const indexPath = "docs/capabilities/index.md"

const CAPABILITY_IDS = [
  "web-design-system",
  "web-auth-entry",
  "web-app-shell",
  "web-projects",
  "web-project-workspace",
  "web-intent-workspace",
  "web-runners",
  "web-memory",
  "web-settings",
  "web-notifications",
  "web-pwa",
  "web-agent-team",
] as const

const OWNERS = new Set([
  "pulse-entry-shell",
  "pulse-today-intents",
  "pulse-intent-workspace",
  "pulse-memory",
  "pulse-read-models",
  "pulse-notifications-inapp",
  "pulse-foundation",
  "pulse-pwa",
  "pulse-e2e-hardening",
  "web-agent-team",
])

type CapabilityRow = {
  id: string
  status: string
  owner: string
  file: string
}

const read = (relativePath: string): string => readFileSync(join(repoRoot, relativePath), "utf8")

const parseRows = (markdown: string): CapabilityRow[] => {
  const rows: CapabilityRow[] = []
  for (const line of markdown.split(/\r?\n/)) {
    if (!line.startsWith("|")) continue
    const cells = line.split("|").map((cell) => cell.trim())
    const idCell = cells[2] ?? ""
    if (!/^`web-[a-z-]+`$/.test(idCell)) continue
    const fileCell = cells[5] ?? ""
    const file = /\(([^)]+\.md)\)/.exec(fileCell)?.[1] ?? ""
    rows.push({
      id: idCell.replaceAll("`", ""),
      status: cells[3] ?? "",
      owner: (cells[4] ?? "").replaceAll("`", ""),
      file,
    })
  }
  return rows
}

const field = (markdown: string, name: string): string | undefined => {
  for (const line of markdown.split(/\r?\n/)) {
    if (line.startsWith(`${name}:`)) return line.slice(name.length + 1).trim()
  }
  return undefined
}

const listAfter = (markdown: string, label: string): string[] => {
  const lines = markdown.split(/\r?\n/)
  const start = lines.findIndex((line) => line.trim() === label)
  if (start === -1) return []
  const values: string[] = []
  for (const line of lines.slice(start + 1)) {
    const bullet = /^\s*-\s+(\S.*)$/.exec(line)
    if (bullet === null) break
    const value = bullet[1]
    if (value === undefined) break
    values.push(value.trim().replaceAll("`", ""))
  }
  return values
}

const escapeRegExp = (value: string): string => value.replace(/[.+^${}()|[\]\\]/g, "\\$&")

const existsInRepo = (relativePath: string): boolean => {
  if (!relativePath.includes("*")) return existsSync(resolve(repoRoot, relativePath))
  const slash = relativePath.lastIndexOf("/")
  const dir = resolve(repoRoot, slash === -1 ? "." : relativePath.slice(0, slash))
  const name = slash === -1 ? relativePath : relativePath.slice(slash + 1)
  if (!existsSync(dir)) return false
  const matcher = new RegExp(`^${escapeRegExp(name).replace(/\*/g, ".*")}$`)
  return readdirSync(dir).some((entry) => matcher.test(entry))
}

describe("capability map", () => {
  it("maps every web capability to existing paths and an owner", () => {
    expect(existsSync(join(repoRoot, indexPath))).toBe(true)
    const rows = parseRows(read(indexPath))

    expect(rows).toHaveLength(12)
    expect(rows.map((row) => row.id)).toEqual([...CAPABILITY_IDS])
    expect(read(indexPath)).toContain("| 12 |")

    for (const row of rows) {
      const filePath = `docs/capabilities/${row.file}`
      expect(existsSync(join(repoRoot, filePath))).toBe(true)
      const markdown = read(filePath)
      expect(["status: delivered", "status: planned"]).toContain(row.status)
      expect(`status: ${field(markdown, "status")}`).toBe(row.status)
      expect(field(markdown, "owner")).toBe(row.owner)
      expect(OWNERS.has(row.owner)).toBe(true)

      if (row.status === "status: delivered") {
        const entryPoints = listAfter(markdown, "entry points:")
        const tests = listAfter(markdown, "tests:")
        expect(entryPoints.length).toBeGreaterThan(0)
        expect(tests.length).toBeGreaterThan(0)
        for (const path of [...entryPoints, ...tests]) {
          expect(existsInRepo(path), `${path} (from ${filePath})`).toBe(true)
        }
      }

      if (row.status === "status: planned") {
        expect(field(markdown, "owner")).toBe(row.owner)
      }
    }

    const capabilityFiles = readdirSync(capabilitiesDir)
      .filter((name) => name.endsWith(".md") && name !== "index.md")
      .sort()
    expect(capabilityFiles).toEqual(CAPABILITY_IDS.map((id) => `${id}.md`).sort())

    const shell = read("docs/capabilities/web-app-shell.md")
    expect(shell).not.toContain("local navigation")
    expect(shell).not.toContain("not persisted")
    expect(shell).not.toContain("only until")
    expect(shell).not.toContain("Shortcuts and their owners")
    expect(shell).toContain("activeProject")

    const statusById = new Map(rows.map((row) => [row.id, row.status]))
    for (const id of [
      "web-auth-entry",
      "web-app-shell",
      "web-settings",
      "web-projects",
      "web-project-workspace",
      "web-runners",
      "web-memory",
    ]) {
      expect(statusById.get(id), `${id} must be delivered by this change`).toBe("status: delivered")
    }
    expect(statusById.get("web-intent-workspace")).toBe("status: delivered")
    const workspace = read("docs/capabilities/web-intent-workspace.md")
    expect(workspace).toContain("## Home")
    expect(workspace).toContain("## Intent index")
    expect(workspace).toContain("web-app-shell.md")
    expect(workspace).toContain("/work")
    for (const path of [
      "apps/web/src/pages/IntentShellPage.tsx",
      "apps/web/src/pages/intentList.ts",
    ]) {
      expect(workspace, `web-intent-workspace.md must name ${path}`).toContain(path)
    }
    for (const retired of [
      "apps/web/src/pages/OverviewPage.tsx",
      "apps/web/src/pages/IntentsPage.tsx",
      "apps/web/src/components/IntentCreateDialog.tsx",
      "apps/web/e2e/pulse-overview.spec.ts",
      "apps/web/e2e/pulse-intents.spec.ts",
    ]) {
      expect(workspace, `web-intent-workspace.md must not name ${retired}`).not.toContain(retired)
    }
    expect(statusById.get("web-pwa")).toBe("status: delivered")
    expect(statusById.get("web-agent-team")).toBe("status: delivered")

    const pwa = rows.find((row) => row.id === "web-pwa")
    expect(pwa?.owner).toBe("pulse-pwa")
    expect(pwa?.file).toBe("web-pwa.md")

    const shellTests = read("docs/capabilities/web-app-shell.md")
    expect(shellTests).toContain("apps/web/e2e/pulse-shell.spec.ts")
    expect(shellTests).toContain("WorkspaceSwitcherHost.tsx")
    expect(shellTests).toContain("apps/web/src/ui/primitives/WorkspaceSwitcher.tsx")
    expect(shellTests).toContain("useVisualViewport.ts")
    expect(shellTests).not.toContain("NotificationToasts")

    const pwaMarkdown = read("docs/capabilities/web-pwa.md")
    expect(pwaMarkdown).toContain("start_url=/work")
    expect(pwaMarkdown).toContain("PushPayload.tag")
    for (const literal of ["intent:<id>", "runner:<id>", "digest"]) {
      expect(pwaMarkdown, `web-pwa.md must record the ${literal} tag`).toContain(literal)
    }
    for (const path of ["apps/api/test/channels.test.ts", "apps/web/src/channels/sw.test.ts"]) {
      expect(pwaMarkdown, `web-pwa.md must name the test ${path}`).toContain(path)
      expect(existsInRepo(path), `${path} must exist for web-pwa.md`).toBe(true)
    }

    const projects = read("docs/capabilities/web-projects.md")
    for (const path of [
      "apps/web/src/pages/WorkspaceSettingsPage.tsx",
      "apps/web/src/components/workspace/InviteMemberSheet.tsx",
      "apps/web/src/components/projects/CreateProjectSheet.tsx",
    ]) {
      expect(projects, `web-projects.md must name ${path}`).toContain(path)
      expect(existsInRepo(path), `${path} must exist for web-projects.md`).toBe(true)
    }
    expect(projects).toContain("POST /api/workspaces/{key}/invitations")
    expect(projects).toContain("AC-5")

    const projectWorkspace = read("docs/capabilities/web-project-workspace.md")
    expect(projectWorkspace).toContain("GET /api/projects/:key/members")
    expect(projectWorkspace).toContain("imports no mutation hook")
    expect(projectWorkspace).not.toContain("apps/web/src/components/AddMemberForm.tsx")

    const memoryMarkdown = read("docs/capabilities/web-memory.md")
    expect(memoryMarkdown).toContain("?workspace=")
    expect(memoryMarkdown).toContain("AC-5")

    const settingsMarkdown = read("docs/capabilities/web-settings.md")
    expect(settingsMarkdown).toContain("Combobox")
    expect(settingsMarkdown).toContain("AC-1")

    const authEntry = read("docs/capabilities/web-auth-entry.md")
    for (const path of [
      "apps/web/src/pages/InvitePage.tsx",
      "apps/web/src/pages/CliPage.tsx",
      "apps/web/e2e/pulse-invite.spec.ts",
      "apps/web/e2e/pulse-cli.spec.ts",
    ]) {
      expect(authEntry, `web-auth-entry.md must name ${path}`).toContain(path)
      expect(existsInRepo(path), `${path} must exist for web-auth-entry.md`).toBe(true)
    }

    const designSystem = rows.find((row) => row.id === "web-design-system")
    expect(designSystem?.status).toBe("status: delivered")
    const delivered = read("docs/capabilities/web-design-system.md")
    for (const path of [
      "apps/web/src/styles/tokens.css",
      "apps/web/src/styles/fonts.css",
      "apps/web/src/styles/base.css",
      "apps/web/src/styles/primitives.css",
      "apps/web/src/styles/shell.css",
      "apps/web/src/ui/primitives",
      "apps/web/src/ui/icons",
      "apps/web/src/ui/brand",
      "apps/web/src/components/shell",
      "apps/web/src/pages/DesignGalleryPage.tsx",
    ]) {
      expect(delivered).toContain(path)
    }
    expect(delivered).toContain("apps/web/src/ui/primitives/ProgressDots.tsx")
    expect(delivered).toContain("apps/web/src/components/intent/IntentRow.tsx")
    for (const path of [
      "apps/web/src/styles/*.test.ts",
      "apps/web/src/ui/primitives/*.test.tsx",
      "apps/web/src/ui/icons/icons.test.tsx",
      "apps/web/src/ui/brand/brand.test.tsx",
      "apps/web/src/components/shell/*.test.tsx",
      "apps/web/src/pages/DesignGalleryPage.test.tsx",
      "apps/web/src/theme/*.test.ts",
    ]) {
      expect(delivered).toContain(path)
    }
    for (const slot of ["href", "link", "subtitle", "children", "hasChildren", "states"]) {
      expect(delivered, `web-design-system.md must record the ${slot} slot`).toContain(slot)
    }
    expect(delivered).toContain("apps/web/src/components/intent/IntentRow.test.tsx")

    for (const path of [
      "apps/web/src/ui/primitives/PriorityIcon.tsx",
      "apps/web/src/ui/primitives/PriorityChip.tsx",
      "apps/web/src/ui/primitives/PriorityMenu.tsx",
      "apps/web/src/ui/primitives/Segmented.tsx",
      "apps/web/src/ui/primitives/Panel.tsx",
      "apps/web/src/ui/primitives/Combobox.tsx",
      "apps/web/src/ui/primitives/InlineEdit.tsx",
      "apps/web/src/ui/primitives/ProjectChip.tsx",
      "apps/web/src/ui/primitives/ProjectFilter.tsx",
      "apps/web/src/ui/primitives/BackRow.tsx",
      "apps/web/src/ui/primitives/StickyAction.tsx",
      "apps/web/src/ui/primitives/useFocusReturn.ts",
      "apps/web/src/ui/primitives/WorkspaceSwitcher.tsx",
      "apps/web/src/components/shell/WorkspaceSwitcherHost.tsx",
      "apps/web/src/hooks/useVisualViewport.ts",
      "apps/web/e2e/pulse-layout.spec.ts",
    ]) {
      expect(delivered, `web-design-system.md must name ${path}`).toContain(path)
      expect(existsInRepo(path), `${path} must exist for web-design-system.md`).toBe(true)
    }
    for (const path of [
      "apps/web/src/components/shell/WorkspaceSwitcherHost.test.tsx",
      "apps/web/src/hooks/useVisualViewport.test.ts",
    ]) {
      expect(delivered, `web-design-system.md must name the test ${path}`).toContain(path)
      expect(existsInRepo(path), `${path} must exist for web-design-system.md`).toBe(true)
    }
    expect(delivered).toContain("41-entry")
    expect(delivered).toContain("43")
    expect(delivered).toContain("apps/web/src/ui/primitives/WorkspaceSwitcher.tsx")
    expect(delivered).toContain("apps/web/src/components/shell/WorkspaceSwitcherHost.tsx")
    expect(delivered).not.toContain("2026-12-10-design-foundation-and-shell.md")
    expect(delivered).toContain("2026-12-10-light-palette-and-token-inventory.md")

    const workspaceSurface = read("docs/capabilities/web-intent-workspace.md")
    for (const path of [
      "apps/web/src/pages/IntentShellPage.tsx",
      "apps/web/src/pages/intentScreen.ts",
      "apps/web/src/components/intent/BatchQuestionCard.tsx",
      "apps/web/src/components/intent/RunnerGroupsBlock.tsx",
      "apps/web/src/components/intent/NowAside.tsx",
      "apps/web/src/components/intent/panels/",
      "apps/web/src/components/intent/TaskView.tsx",
      "apps/web/src/pages/intentScreen.boundary.test.ts",
      "apps/web/e2e/intent-workspace.spec.ts",
    ]) {
      expect(workspaceSurface, `web-intent-workspace.md must name ${path}`).toContain(path)
    }
  })

  it("names the Work home entry points and tests in the app shell capability", () => {
    const shell = read("docs/capabilities/web-app-shell.md")
    for (const path of [
      "apps/web/src/pages/WorkHomePage.tsx",
      "apps/web/src/pages/workHome.ts",
      "apps/web/src/components/work/",
      "apps/web/src/components/shell/useRouteWorkspace.ts",
      "apps/web/src/styles/screens.css",
    ]) {
      expect(shell, `web-app-shell.md must name ${path}`).toContain(path)
      expect(existsInRepo(path), `${path} must exist for web-app-shell.md`).toBe(true)
    }
    for (const path of [
      "apps/web/src/pages/WorkHomePage.test.tsx",
      "apps/web/src/pages/workHome.test.ts",
      "apps/web/src/pages/workHome.boundary.test.ts",
      "apps/web/e2e/pulse-work.spec.ts",
      "apps/web/e2e/pulse-layout.spec.ts",
      "apps/web/e2e/pulse-a11y.spec.ts",
      "apps/web/e2e/pulse-surfaces.spec.ts",
    ]) {
      expect(shell, `web-app-shell.md must name the test ${path}`).toContain(path)
      expect(existsInRepo(path), `${path} must exist for web-app-shell.md`).toBe(true)
    }
    expect(shell).toContain("AC-1")
    expect(shell).toContain("projectCount")
    expect(shell).toContain("«Пространство»")
  })

  it("names the one intent screen in the intent workspace capability", () => {
    const workspace = read("docs/capabilities/web-intent-workspace.md")

    for (const path of [
      "apps/web/src/pages/IntentShellPage.tsx",
      "apps/web/src/pages/intentScreen.ts",
      "apps/web/src/components/intent/BatchQuestionCard.tsx",
      "apps/web/src/components/intent/RunnerGroupsBlock.tsx",
      "apps/web/src/components/intent/DetailsSheet.tsx",
      "apps/web/src/components/intent/FrontOfficePanel.tsx",
      "apps/web/src/components/intent/TaskView.tsx",
      "apps/web/src/pages/intentScreen.boundary.test.ts",
      "apps/web/src/components/intent/BatchQuestionCard.test.tsx",
      "apps/web/src/components/intent/RunnerGroupsBlock.test.tsx",
    ]) {
      expect(workspace, `web-intent-workspace.md must name ${path}`).toContain(path)
    }
    for (const retired of [
      "IntentOfficePage",
      "IntentTaskPage",
      "IntentExecutionTab",
      "IntentAcceptanceTab",
      "IntentOverviewTab",
      "IntentContextTab",
      "IntentRoutePages",
      "EscalationAnswerForm",
      "drawer stays reachable",
      "still reserved",
      "stub.message",
      "RouteStubs",
    ]) {
      expect(workspace, `web-intent-workspace.md must not claim ${retired}`).not.toContain(
        retired,
      )
    }
  })

  it("maps ten capabilities including web-notifications", () => {
    const rows = parseRows(read(indexPath))
    expect(rows).toHaveLength(12)

    const notifications = rows.find((row) => row.id === "web-notifications")
    expect(notifications).toBeDefined()
    if (notifications === undefined) throw new Error("web-notifications row is missing")
    expect(notifications.status).toBe("status: delivered")
    expect(notifications.owner).toBe("pulse-notifications-inapp")
    expect(notifications.file).toBe("web-notifications.md")

    const markdown = read(`docs/capabilities/${notifications.file}`)
    for (const path of [
      "apps/web/src/pages/NotificationsPage.tsx",
      "apps/web/src/components/shell/NotificationBell.tsx",
      "apps/web/src/components/shell/NotificationRow.tsx",
      "apps/web/src/components/shell/ActiveNotificationRow.tsx",
      "apps/api/src/routes/notifications.ts",
      "apps/api/src/read-models/notifications.ts",
      "apps/api/src/notifications/service.ts",
      "apps/api/src/channels/messages.ts",
      "packages/contracts/src/notifications.ts",
      "apps/api/test/notifications.test.ts",
      "apps/api/test/notifications-sse.test.ts",
      "apps/api/test/notifications-active.test.ts",
      "packages/contracts/test/notifications.test.ts",
      "apps/web/src/components/shell/NotificationBell.test.tsx",
      "apps/web/src/components/shell/NotificationRow.test.tsx",
      "apps/web/src/components/shell/ActiveNotificationRow.test.tsx",
      "apps/web/src/pages/NotificationsPage.test.tsx",
      "apps/web/e2e/pulse-notifications.spec.ts",
    ]) {
      expect(markdown, `web-notifications.md must name ${path}`).toContain(path)
    }
    expect(markdown).toContain("/notifications/active")
    expect(markdown).not.toContain("NotificationToasts")
    expect(markdown).not.toContain("arrival toast")

    const shell = read("docs/capabilities/web-app-shell.md")
    expect(shell).not.toContain("There is no bell")
    expect(shell).not.toContain("NotificationToasts")

    const runners = read("docs/capabilities/web-runners.md")
    expect(runners).toContain("/runners?runner=")
    for (const path of [
      "apps/web/src/components/runners/CapacityHero.tsx",
      "apps/web/src/components/runners/QueueTable.tsx",
      "apps/web/e2e/pulse-surfaces.spec.ts",
    ]) {
      expect(runners, `web-runners.md must name ${path}`).toContain(path)
      expect(existsInRepo(path), `${path} must exist for web-runners.md`).toBe(true)
    }
    expect(runners).toContain("PUT /api/runners/{id}/batch-pause")
    expect(runners).toContain("staleProjectKeys")

    const agents = read("docs/capabilities/web-agent-team.md")
    expect(agents).toContain("Каталог · только администраторы")

    const design = read("docs/capabilities/web-design-system.md")
    expect(design).toContain("120 ms")
    expect(design).toContain("apps/web/src/ui/primitives/Skeleton.test.tsx")
    expect(existsInRepo("apps/web/src/ui/primitives/Skeleton.test.tsx")).toBe(true)
  })

  it("keeps ten rows and names the channel entry points", () => {
    const rows = parseRows(read(indexPath))
    expect(rows).toHaveLength(12)

    const notifications = rows.find((row) => row.id === "web-notifications")
    expect(notifications).toBeDefined()
    if (notifications === undefined) throw new Error("web-notifications row is missing")
    expect(notifications.status).toBe("status: delivered")
    expect(notifications.owner).toBe("pulse-notifications-inapp")

    const markdown = read(`docs/capabilities/${notifications.file}`)
    expect(markdown).toContain("AC-CH-01")
    expect(markdown).toContain("AC-CH-29")

    for (const path of [
      "apps/api/src/channels/",
      "apps/api/src/routes/channels.ts",
      "apps/api/src/routes/telegram-webhook.ts",
      "apps/api/src/routes/email-unsubscribe.ts",
      "packages/contracts/src/channels.ts",
      "apps/web/src/pages/NotificationSettingsPage.tsx",
      "apps/web/src/channels/push.ts",
      "apps/web/public/sw.js",
      "apps/web/src/styles/channels.css",
    ]) {
      expect(markdown, `web-notifications.md must name ${path}`).toContain(path)
    }

    for (const path of [
      "apps/api/test/channels.test.ts",
      "apps/api/test/channels-delivery.test.ts",
      "apps/api/test/channels-quiet-hours.test.ts",
      "apps/api/test/channels-telegram.test.ts",
      "apps/api/test/channels-email.test.ts",
      "apps/api/test/channels-vapid.test.ts",
      "apps/api/test/channels-transports.test.ts",
      "apps/api/test/channels-security.test.ts",
      "packages/contracts/test/channels.test.ts",
      "apps/web/src/pages/NotificationSettingsPage.test.tsx",
      "apps/web/src/channels/sw.test.ts",
      "apps/web/src/channels/push.test.ts",
      "apps/web/src/components/shell/AppShell.test.tsx",
      "apps/web/e2e/channels.spec.ts",
    ]) {
      expect(markdown, `web-notifications.md must name ${path}`).toContain(path)
    }
  })
})
