import { existsSync, readFileSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { describe, expect, it } from "vitest"

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..")

const readDoc = (relativePath: string): string =>
  readFileSync(join(repoRoot, relativePath), "utf8")

describe("repository documentation", () => {
  it("documents the runner ownership, telemetry and revoked section", () => {
    const runners = readDoc("docs/capabilities/web-runners.md")
    const projectWorkspace = readDoc("docs/capabilities/web-project-workspace.md")
    const webUi = readDoc("docs/development/web-ui.md")
    const adr = readDoc("docs/adr/2026-11-30-runner-ownership-and-telemetry.md")

    for (const literal of [
      "ownerName",
      "maxConcurrentJobs",
      "cpuLoadPercent",
      "Отозванные",
      "RunnerOwnerGroups",
      "/api/runners",
      "web-project-workspace",
    ]) {
      expect(runners).toContain(literal)
    }
    expect(projectWorkspace).toContain("RunnerOwnerGroups")
    expect(projectWorkspace).toContain("Отозванные")
    expect(webUi).toContain("GET /api/runners")
    expect(adr).toContain("Status: accepted")
    expect(adr).toContain("protocol-1")
  })

  it("documents the foundation contract and decisions", () => {
    const agents = readDoc("AGENTS.md")
    const adr = readDoc("docs/adr/2026-11-27-pulse-design-foundation.md")

    for (const literal of ["mobile web", "PWA", "full parity"]) {
      expect(agents).toContain(literal)
    }
    expect(agents).not.toContain("do not add a mobile UI")
    expect(agents).toContain("Conventions — TypeScript")
    expect(agents).toContain("cargo fmt --check")

    expect(adr).toContain("Status: accepted")
    expect(adr).toContain("token layer")
    expect(adr).toContain("Radix")
    expect(adr).toContain("dark")
    expect(adr).toContain("system")
    expect(adr).toContain("sha256")
    expect(adr).toContain("split")
    expect(adr).toContain("184320")
    expect(adr).toContain("30720")
    expect(adr).toContain("180")
    expect(adr).toContain("30")
    expect(adr).toContain("39")
    expect(adr).toContain("--color-orb-highlight")
    expect(adr).toContain("legacy compatibility")
    expect(adr).toContain("dynamicImports")
    expect(adr).toContain("docs/capabilities/index.md")
  })

  it("documents the public entry, the redirects and the routing ADR", () => {
    const webUi = readDoc("docs/development/web-ui.md")
    const adrPath = "docs/adr/2026-11-27-public-authenticated-routing.md"
    const adr = readDoc(adrPath)

    for (const route of [
      "`/`",
      "`/login`",
      "`/auth/error`",
      "`/today`",
      "`/overview`",
      "`/intents`",
      "`/intents/:id`",
      "`/intents/:id/spec`",
      "`/projects`",
      "`/projects/:key`",
      "`/projects/:key/members`",
      "`/projects/:key/settings`",
      "`/projects/:key/runners`",
      "`/projects/:key/intents`",
      "`/projects/:key/memory`",
      "`/runners`",
      "`/memory`",
      "`/memory?project=`",
      "`/settings`",
      "`/workspace`",
      "`/invite`",
      "`/cli`",
      "`?workspace=`",
      "`/agents`",
      "`/$`",
    ]) {
      expect(webUi, `web-ui.md must document ${route}`).toContain(route)
    }
    expect(webUi).toContain("/api/projects/:key/memory/search")
    for (const redirect of ["`/overview`", "`/today`", "`/intents`"]) {
      expect(webUi, `web-ui.md must document the ${redirect} redirect row`).toContain(
        `| ${redirect} | redirect to \`/work\``,
      )
    }
    expect(webUi).toContain("Planned (owner)")
    expect(webUi).not.toContain("not part of the current router")

    const plannedAt = webUi.indexOf("## Planned (owner)")
    expect(plannedAt).toBeGreaterThan(-1)
    const plannedEnd = webUi.indexOf("\n## ", plannedAt + 1)
    const planned = webUi.slice(plannedAt, plannedEnd === -1 ? undefined : plannedEnd)
    expect(planned).not.toContain("`/notifications`")
    expect(planned).not.toContain("`/today`")
    expect(planned).not.toContain("`/intents`")
    expect(planned).toContain("pulse-notifications-inapp")

    expect(adr).toContain("Status: accepted")
    expect(adr).toContain("returnTo")
    expect(adr).toContain("unsafe-inline")
    expect(adr).toContain("pulse-intent-workspace")
    expect(adr).toContain("beforeLoad")
    expect(adr).toContain("two layout")
    expect(adr).toContain("sha256")
    expect(adr).toContain("lazyRouteComponent")
    expect(adr).toContain("public 404")
    expect(adr).toContain("740d8668")
  })

  it("documents the one intent screen, the Journal and the shell contract", () => {
    const webUi = readDoc("docs/development/web-ui.md")
    for (const literal of [
      "| `/work` (`?workspace=`, `?project=`, `?segment=`) |",
      "| `/intents/:id` (`?panel=`, `?task=`, `?q=`) |",
      "| `/runners` (`?workspace=`, `?project=`, `?runner=`) |",
      "| `/memory` (`?workspace=`, `?project=`) |",
      "| `/workspace` |",
      "| `/invite` (`#<token>`) |",
      "| `/cli` |",
      "| `/notifications` |",
      "«Новый интент»",
      "`/`",
      "pulse-shell.spec.ts",
    ]) {
      expect(webUi, `web-ui.md must document ${literal}`).toContain(literal)
    }
  })

  it("documents the one intent screen, its panels and the intent redirects", () => {
    const webUi = readDoc("docs/development/web-ui.md")
    const compactWebUi = webUi.replace(/\s+/g, " ")

    for (const panel of ["spec", "plan", "execution", "checks", "files", "acceptance"]) {
      expect(compactWebUi, `the panel table must document ${panel}`).toContain(`| \`${panel}\` |`)
    }

    for (const redirect of [
      "| `/intents/:id/office` | `/intents/:id` |",
      "| `/intents/:id/spec` | `?panel=spec` |",
      '| `/intents/:id/critic` | `?panel=spec`, `hash: "spec-check"` |',
      "| `/intents/:id/plan` | `?panel=plan` |",
      "| `/intents/:id/build` | `?panel=execution` |",
      "| `/intents/:id/execution` | `?panel=execution` |",
      "| `/intents/:id/acceptance` | `?panel=acceptance` |",
      "| `/intents/:id/memory` | `?panel=spec` |",
      "| `/intents/:id/context` | `?panel=spec` |",
      "| `/intents/:id/evidence` | `?panel=acceptance` |",
      "| `/intents/:id/tasks/:taskId` | `?panel=execution&task=:taskId` |",
    ]) {
      expect(compactWebUi, `web-ui.md must document the redirect ${redirect}`).toContain(redirect)
    }

    expect(webUi).not.toContain("| `/intents/:id/tasks/:taskId` | standalone lazy task page")
    expect(webUi).not.toContain("| `/intents/:id/office` | standalone Front Office page")

    const executionAt = webUi.indexOf("### Execution hierarchy and the task page")
    expect(executionAt).toBeGreaterThan(-1)
    const executionEnd = webUi.indexOf("\n## ", executionAt + 1)
    const execution = webUi.slice(executionAt, executionEnd === -1 ? undefined : executionEnd)
    expect(execution).toContain("IntentRow")
    expect(execution).toContain("workflow")
    expect(execution).toContain("`/intents/:id?panel=execution&task=:taskId`")
    expect(execution).toContain("TaskView")
    expect(execution).not.toContain("/intents/:id/tasks/:taskId")
  })

  it("documents the read-model contracts", () => {
    const webUi = readDoc("docs/development/web-ui.md")
    const adr = readDoc("docs/adr/2026-11-27-read-model-contracts.md")

    for (const literal of [
      "/api/intents/:id/spec/versions",
      "/api/intents/:id/messages",
      "/api/search",
      "/api/me/context",
      "/api/today",
    ]) {
      expect(webUi, `web-ui.md must document ${literal}`).toContain(literal)
    }
    expect(webUi.indexOf("| `GET /api/today` |")).toBeGreaterThan(
      webUi.indexOf("## Planned (owner)"),
    )
    expect(webUi).not.toContain("GET is missing")
    expect(webUi).not.toContain("returns the latest spec only")

    for (const literal of [
      "Status: accepted",
      "user-scoped SSE",
      "trgm",
      "query budget",
      "rollback",
    ]) {
      expect(adr, `ADR must contain ${literal}`).toContain(literal)
    }
  })

  it('documents the memory surface and the memory ADR', () => {
    const webUi = readDoc("docs/development/web-ui.md")
    const adr = readDoc("docs/adr/2026-11-27-memory-read-surface.md")
    const index = readDoc("docs/capabilities/index.md")

    for (const literal of [
      "/api/projects/:key/memory/bundle",
      "/api/intents/:id/memory",
      "/api/memory/health",
    ]) {
      expect(webUi, `web-ui.md must document ${literal}`).toContain(literal)
    }
    expect(index).toContain("| 8 | `web-memory` | status: delivered |")

    expect(adr).toContain("Status: accepted")
    for (const literal of ["MemoryBundle", "DegradedRegistry", "memory.updated", "rollback"]) {
      expect(adr, `the memory ADR must contain ${literal}`).toContain(literal)
    }
  })

  it("documents the conversation, the batch card and the retired office page", () => {
    const webUi = readDoc("docs/development/web-ui.md")
    const compactWebUi = webUi.replace(/\s+/g, " ")

    expect(compactWebUi).toContain("| `/intents/:id/office` | `/intents/:id` |")
    for (const literal of [
      "FrontOfficePanel",
      "«Свой вариант»",
      "«Не знаю, решите сами»",
      "«Показать более ранние»",
      "«Автор не указан»",
    ]) {
      expect(webUi, `web-ui.md must document ${literal}`).toContain(literal)
    }

    const intentRow = webUi
      .split(/\r?\n/)
      .find((line) => line.startsWith("| `/intents/:id`") && line.includes("`?panel=`"))
    expect(intentRow, "web-ui.md must document the /intents/:id row").toBeDefined()
    for (const literal of ["batch question card", "conversation", "«Сейчас»", "«Детали»"]) {
      expect(intentRow ?? "", `the intent row must carry ${literal}`).toContain(literal)
    }

    for (const retired of [
      "standalone Front Office page",
      "opens the front-office drawer",
      "drawer stays live",
      "stays reserved",
      "reserved Front Office page",
      "drawer stays until",
      "and the reserved `/intents/:id/office`",
      "reserved ux-refresh URLs",
    ]) {
      expect(webUi, `web-ui.md must not claim ${retired}`).not.toContain(retired)
    }

    const shellAt = webUi.indexOf("## Shell contract (UX refresh)")
    expect(shellAt).toBeGreaterThan(-1)
    const shellEnd = webUi.indexOf("\n## ", shellAt + 1)
    const shell = webUi.slice(shellAt, shellEnd === -1 ? undefined : shellEnd)
    expect(shell).not.toContain("reserved")
    expect(shell).not.toContain("stub.message")
  })

  it("records the single intent screen and the Journal decision", () => {
    const adrPath = "docs/adr/2026-12-12-single-intent-screen-and-journal.md"
    const adr = readDoc(adrPath)
    const changelog = readDoc("CHANGELOG.md")
    const workspace = readDoc("docs/capabilities/web-intent-workspace.md")
    const notifications = readDoc("docs/capabilities/web-notifications.md")
    const runners = readDoc("docs/capabilities/web-runners.md")

    expect(existsSync(join(repoRoot, adrPath)), `${adrPath} must exist`).toBe(true)
    expect(adr).toContain("# 2026-12-12: Single intent screen and the Journal")
    expect(adr).toContain("Status: Accepted")
    expect(adr).toContain("Supersedes")
    for (const literal of [
      "docs/adr/2026-11-30-ux-refresh-workspace.md",
      "decision 1",
      "decision 2",
      "decision 3",
      "docs/adr/2026-11-30-front-office-page.md",
      "the one intent screen",
      "`?panel=spec",
      "`?task=",
      "`?q=",
      "| `/intents/:id/tasks/:taskId` | `?panel=execution&task=:taskId` |",
      "`POST /api/intents/:id/answers`",
      "RunnerGroupsBlock",
      "read or resolved rows",
      "status=history|resolved|read",
      "notificationTargetPath",
      "/runners?runner=<id>",
      "p-runner-row--highlight",
      "No migration and no new route",
      "## Rollback",
    ]) {
      expect(adr, `the single intent screen ADR must record ${literal}`).toContain(literal)
    }

    for (const path of [
      "apps/web/src/pages/IntentShellPage.tsx",
      "apps/web/src/pages/intentScreen.ts",
      "apps/web/src/components/intent/BatchQuestionCard.tsx",
      "apps/web/src/components/intent/RunnerGroupsBlock.tsx",
      "apps/web/src/components/intent/panels/",
      "apps/web/src/pages/intentScreen.boundary.test.ts",
    ]) {
      expect(workspace, `web-intent-workspace.md must name ${path}`).toContain(path)
    }
    for (const path of [
      "apps/web/src/pages/NotificationsPage.tsx",
      "apps/api/src/channels/messages.ts",
      "notificationTargetPath",
    ]) {
      expect(notifications, `web-notifications.md must name ${path}`).toContain(path)
    }
    expect(runners).toContain("p-runner-row--highlight")

    expect(changelog).toContain("[Unreleased]")
    expect(changelog).toContain("One intent screen and the Journal")
    expect(changelog).toContain(adrPath)
  })

  it("records the remaining surfaces and the delivery proof", () => {
    const adrPath = "docs/adr/2026-12-12-remaining-surfaces-and-proof.md"
    const adr = readDoc(adrPath)
    const webUi = readDoc("docs/development/web-ui.md")
    const overview = readDoc("docs/architecture/overview.md")
    const changelog = readDoc("CHANGELOG.md")
    const projects = readDoc("docs/capabilities/web-projects.md")
    const projectWorkspace = readDoc("docs/capabilities/web-project-workspace.md")
    const runners = readDoc("docs/capabilities/web-runners.md")
    const memory = readDoc("docs/capabilities/web-memory.md")
    const settings = readDoc("docs/capabilities/web-settings.md")
    const authEntry = readDoc("docs/capabilities/web-auth-entry.md")
    const shell = readDoc("docs/capabilities/web-app-shell.md")
    const intentWorkspace = readDoc("docs/capabilities/web-intent-workspace.md")
    const notifications = readDoc("docs/capabilities/web-notifications.md")
    const pwa = readDoc("docs/capabilities/web-pwa.md")
    const agents = readDoc("docs/capabilities/web-agent-team.md")
    const design = readDoc("docs/capabilities/web-design-system.md")

    expect(existsSync(join(repoRoot, adrPath)), `${adrPath} must exist`).toBe(true)
    expect(adr).toContain("# 2026-12-12: Remaining surfaces and the delivery proof")
    expect(adr).toContain("Status: Accepted")
    for (const literal of [
      "/workspace",
      "/invite",
      "/cli",
      'sessionStorage["intentra.invite.token"]',
      "the project member writes are gone",
      "CapacityHero",
      "QueueTable",
      "PUT /api/runners/{id}/batch-pause",
      "?workspace=",
      "activeNotificationGroups",
      "workspaceAccess('viewer')",
      "intent:<id>",
      "runner:<id>",
      "digest",
      "120 ms",
      "No migration",
      "93",
      "92",
      "## Rollback",
    ]) {
      expect(adr, `the remaining surfaces ADR must record ${literal}`).toContain(literal)
    }

    for (const literal of [
      "| `/workspace` |",
      "| `/invite` (`#<token>`) |",
      "| `/cli` |",
      "| `/memory` (`?workspace=`, `?project=`) |",
      "| `/runners` (`?workspace=`, `?project=`, `?runner=`) |",
      "GET /api/workspaces/{key}/notifications/active",
      "pulse-surfaces.spec.ts",
      "pulse-invite.spec.ts",
      "pulse-cli.spec.ts",
    ]) {
      expect(webUi, `web-ui.md must record ${literal}`).toContain(literal)
    }
    expect(webUi).not.toContain("the 120 ms skeleton delay from `EXPERIENCE.md` is not")

    for (const literal of ["activeNotificationGroups", "intent:<id>", "digest"]) {
      expect(overview, `the overview must record ${literal}`).toContain(literal)
    }

    for (const [name, file] of [
      ["web-projects", projects],
      ["web-project-workspace", projectWorkspace],
      ["web-runners", runners],
      ["web-memory", memory],
      ["web-settings", settings],
      ["web-auth-entry", authEntry],
      ["web-app-shell", shell],
      ["web-intent-workspace", intentWorkspace],
      ["web-notifications", notifications],
      ["web-pwa", pwa],
      ["web-agent-team", agents],
      ["web-design-system", design],
    ] as const) {
      expect(file, `${name}.md must stay delivered`).toContain("status: delivered")
      expect(file, `${name}.md must name its AC ids`).toContain("AC-")
    }

    for (const literal of ["WorkspaceSettingsPage.tsx", "POST /api/workspaces/{key}/invitations"]) {
      expect(projects, `web-projects.md must name ${literal}`).toContain(literal)
    }
    expect(projectWorkspace).toContain("imports no mutation hook")
    expect(projectWorkspace).not.toContain("apps/web/src/components/AddMemberForm.tsx")
    for (const literal of [
      "CapacityHero.tsx",
      "QueueTable.tsx",
      "PUT /api/runners/{id}/batch-pause",
      "staleProjectKeys",
    ]) {
      expect(runners, `web-runners.md must name ${literal}`).toContain(literal)
    }
    expect(memory).toContain("?workspace=")
    expect(settings).toContain("Combobox")
    for (const literal of [
      "InvitePage.tsx",
      "CliPage.tsx",
      "pulse-invite.spec.ts",
      "pulse-cli.spec.ts",
    ]) {
      expect(authEntry, `web-auth-entry.md must name ${literal}`).toContain(literal)
    }
    expect(shell).toContain("projectCount")
    expect(shell).toContain("«Пространство»")
    for (const literal of [
      "ActiveNotificationRow.tsx",
      "notifications-active.test.ts",
      "/notifications/active",
    ]) {
      expect(notifications, `web-notifications.md must name ${literal}`).toContain(literal)
    }
    for (const literal of ["PushPayload.tag", "intent:<id>", "runner:<id>", "digest"]) {
      expect(pwa, `web-pwa.md must record ${literal}`).toContain(literal)
    }
    expect(agents).toContain("Каталог · только администраторы")
    expect(design).toContain("120 ms")
    expect(design).toContain("apps/web/src/ui/primitives/Skeleton.test.tsx")

    expect(changelog).toContain("[Unreleased]")
    for (const area of ["Remaining surfaces", "Grouped bell", "Push tag", "Delivery proof"]) {
      expect(changelog, `CHANGELOG.md must record ${area}`).toContain(area)
    }
    expect(changelog.split(adrPath).length - 1).toBeGreaterThanOrEqual(4)
  })

  it("documents the Pulse screen data flow and the screen data flow ADR", () => {
    const webUi = readDoc("docs/development/web-ui.md")
    const adrPath = "docs/adr/2026-11-27-pulse-screen-data-flow.md"
    const adr = readDoc(adrPath)

    expect(webUi).toContain("/api/today")
    expect(webUi).toContain("user-scoped SSE")
    expect(webUi).toContain("activeProject")
    expect(webUi).not.toContain("honest placeholder")
    expect(webUi).not.toContain("one call per accessible project")

    for (const literal of [
      "Status: accepted",
      "read-model",
      "per-surface",
      "activeProject",
      "rollback",
      adrPath,
    ]) {
      expect(adr, `the screen data flow ADR must contain ${literal}`).toContain(literal)
    }
  })

  it("documents the in-app notifications and the in-app notifications ADR", () => {
    const webUi = readDoc("docs/development/web-ui.md")
    const adrPath = "docs/adr/2026-11-28-in-app-notifications.md"
    const adr = readDoc(adrPath)

    const routesAt = webUi.indexOf("## Screens and routes")
    const plannedAt = webUi.indexOf("## Planned (owner)")
    expect(routesAt).toBeGreaterThan(-1)
    expect(plannedAt).toBeGreaterThan(routesAt)
    const plannedEnd = webUi.indexOf("\n## ", plannedAt + 1)
    const planned = webUi.slice(plannedAt, plannedEnd === -1 ? undefined : plannedEnd)
    expect(webUi.slice(routesAt, plannedAt)).toContain("`/notifications`")
    expect(planned).not.toContain("`/notifications`")

    for (const literal of [
      "/api/notifications",
      "/api/notifications/unread-count",
      "/api/notifications/{id}/read",
      "/api/notifications/read-all",
      "/api/workspaces/{key}/notifications/active",
      "ActiveNotificationList",
      "intent:<id>",
      "runner:<id>",
      "questionCount",
      "notificationIds",
      "notification.created",
      "notification.read",
      "projectId: null",
      "recipientUserId",
    ]) {
      expect(webUi, `web-ui.md must document ${literal}`).toContain(literal)
    }

    for (const literal of [
      "Status: accepted",
      "recipientUserId",
      "90 days",
      "SSE replay",
      "projectId: null",
      "rollback",
    ]) {
      expect(adr, `the in-app notifications ADR must contain ${literal}`).toContain(literal)
    }
  })

  it("documents the PWA capability and the PWA ADR", () => {
    const webUi = readDoc("docs/development/web-ui.md")
    const adrPath = "docs/adr/2026-11-28-pwa-offline-shell.md"
    const adr = readDoc(adrPath)
    const capability = readDoc("docs/capabilities/web-pwa.md")
    const index = readDoc("docs/capabilities/index.md")

    expect(index).toContain("| 11 | `web-pwa` | status: delivered | `pulse-pwa` |")
    expect(index).toContain("| 12 | `web-agent-team` | status: delivered | `web-agent-team` |")
    expect(webUi).toContain("/agents")
    expect(webUi).toContain("one-screen order")
    expect(capability).toContain("status: delivered")
    expect(capability).toContain("owner: pulse-pwa")
    for (const entry of [
      "apps/web/public/manifest.webmanifest",
      "apps/web/public/sw.js",
      "apps/web/src/pwa/readCache.ts",
      "apps/web/src/pwa/runtime.ts",
      "scripts/e2e-pwa-image.sh",
    ]) {
      expect(capability).toContain(entry)
    }

    const pwaAt = webUi.indexOf("## PWA, offline and install")
    expect(pwaAt).toBeGreaterThan(-1)
    for (const literal of [
      "/manifest.webmanifest",
      "/sw.js",
      "intentra-precache-",
      "intentra.read-cache",
      "intentra.read-cache.voided",
      "intentra.session",
      "ownerId",
      "e2e:pwa",
      "initials",
      "worker-src",
      "manifest-src",
      "style-src-attr",
    ]) {
      expect(webUi, `web-ui.md PWA section must document ${literal}`).toContain(literal)
    }

    for (const literal of [
      "Status: accepted",
      "CDP Page.getInstallabilityErrors",
      "intentra-precache-",
      "intentra.read-cache",
      "intentra.read-cache.voided",
      "rollback",
      "intentra.session",
      "ownerId",
    ]) {
      expect(adr, `the PWA ADR must contain ${literal}`).toContain(literal)
    }
  })

  it("records the light palette, the work start and the removed arrival toasts", () => {
    const webUi = readDoc("docs/development/web-ui.md")
    const design = readDoc("docs/capabilities/web-design-system.md")
    const paletteAdrPath = "docs/adr/2026-12-10-light-palette-and-token-inventory.md"
    const toastAdrPath = "docs/adr/2026-12-10-arrival-toasts-removed.md"

    for (const adrPath of [paletteAdrPath, toastAdrPath]) {
      expect(existsSync(join(repoRoot, adrPath)), `${adrPath} must exist`).toBe(true)
      const adr = readDoc(adrPath)
      expect(adr, `${adrPath} must be accepted`).toContain("Status: accepted")
      expect(adr, `${adrPath} must name the superseded decision`).toContain("Supersedes")
      expect(adr, `${adrPath} must carry a rollback`).toContain("## Rollback")
    }

    const paletteAdr = readDoc(paletteAdrPath)
    expect(paletteAdr).toContain("# 2026-12-10: Light palette and token inventory")
    expect(paletteAdr).toContain(
      "Supersedes: docs/adr/2026-11-27-pulse-design-foundation.md decision 1 (the token inventory) only; the rest of that ADR stays accepted",
    )
    expect(paletteAdr).toContain("41 colour entries")
    expect(paletteAdr).toContain("--color-surface-hover")
    expect(paletteAdr).toContain("--color-accent-strong")
    expect(paletteAdr).toContain("--duration-route")

    const toastAdr = readDoc(toastAdrPath)
    expect(toastAdr).toContain("# 2026-12-10: Arrival toasts removed")
    expect(toastAdr).toContain(
      "Supersedes: docs/adr/2026-11-28-in-app-notifications.md decision 6 (the arrival toasts) only; the rest of that ADR stays accepted",
    )
    expect(toastAdr).toContain("The bell and the Journal are the arrival surfaces")

    expect(webUi).toContain('start_url: "/work"')
    expect(webUi).toContain("#E7EDF1")
    expect(webUi).not.toContain("Arrival toasts")

    expect(design).toContain("41-entry")
    expect(design).toContain("44")
    expect(design).not.toContain("2026-12-10-design-foundation-and-shell.md")
  })

  it("documents the end-to-end and accessibility evidence and the CI jobs", () => {
    const webUi = readDoc("docs/development/web-ui.md")
    const index = readDoc("docs/capabilities/index.md")

    const evidenceAt = webUi.indexOf("## End-to-end and accessibility evidence")
    expect(evidenceAt).toBeGreaterThan(-1)
    const evidenceEnd = webUi.indexOf("\n## ", evidenceAt + 1)
    const evidence = webUi.slice(evidenceAt, evidenceEnd === -1 ? undefined : evidenceEnd)
    for (const spec of [
      "e2e/pulse-flows.spec.ts",
      "e2e/pulse-a11y.spec.ts",
      "e2e/pulse-navigation.spec.ts",
      "e2e/pulse-states.spec.ts",
      "e2e/pulse-surfaces.spec.ts",
      "e2e/pulse-invite.spec.ts",
      "e2e/pulse-cli.spec.ts",
      "e2e/pwa.spec.ts",
      "e2e/pwa-push.spec.ts",
    ]) {
      expect(evidence, `web-ui.md evidence section must name ${spec}`).toContain(spec)
    }
    for (const command of ["pnpm -w e2e", "pnpm -w e2e:pwa", "src/styles/tokens.test.ts"]) {
      expect(evidence, `web-ui.md evidence section must name ${command}`).toContain(command)
    }
    for (const job of ["web-e2e", "web-pwa"]) {
      expect(evidence, `web-ui.md evidence section must name CI job ${job}`).toContain(job)
    }

    const verificationAt = index.indexOf("## Verification")
    expect(verificationAt).toBeGreaterThan(-1)
    const verificationEnd = index.indexOf("\n## ", verificationAt + 1)
    const verification = index.slice(
      verificationAt,
      verificationEnd === -1 ? undefined : verificationEnd,
    )
    for (const command of ["pnpm -w e2e", "pnpm -w e2e:pwa", "src/styles/tokens.test.ts"]) {
      expect(verification, `capability index must name ${command}`).toContain(command)
    }
    for (const job of ["web-e2e", "web-pwa"]) {
      expect(verification, `capability index must name CI job ${job}`).toContain(job)
    }
  })

  it("documents the notification channels and the notification channels ADR", () => {
    const webUi = readDoc("docs/development/web-ui.md")
    const adrPath = "docs/adr/2026-11-28-notification-channels.md"
    const adr = readDoc(adrPath)

    const routesAt = webUi.indexOf("## Screens and routes")
    const plannedAt = webUi.indexOf("## Planned (owner)")
    expect(routesAt).toBeGreaterThan(-1)
    expect(plannedAt).toBeGreaterThan(routesAt)
    expect(webUi.slice(routesAt, plannedAt)).toContain("`/settings/notifications`")

    const channelsAt = webUi.indexOf("## Notification channels")
    expect(channelsAt).toBeGreaterThan(-1)
    const channelsEnd = webUi.indexOf("\n## ", channelsAt + 1)
    const channels = webUi.slice(channelsAt, channelsEnd === -1 ? undefined : channelsEnd)

    for (const operation of [
      "GET /api/channels",
      "PATCH /api/channels",
      "POST /api/channels/push/subscriptions",
      "DELETE /api/channels/push/subscriptions",
      "POST /api/channels/telegram/link",
      "DELETE /api/channels/telegram/link",
      "POST /api/webhooks/telegram",
      "GET /api/channels/email/unsubscribe",
      "POST /api/channels/email/unsubscribe",
    ]) {
      expect(channels, `web-ui.md channels section must document ${operation}`).toContain(operation)
    }

    const privateKeyVariable = "VAPID_" + "PRIVATE_KEY"
    const botTokenVariable = "TELEGRAM_" + "BOT_TOKEN"
    const smtpUrlVariable = "SMTP" + "_URL"
    const unsubscribeSecretVariable = "EMAIL_UNSUBSCRIBE" + "_SECRET"

    for (const variable of [
      "VAPID_PUBLIC_KEY",
      privateKeyVariable,
      "VAPID_SUBJECT",
      botTokenVariable,
      "TELEGRAM_BOT_USERNAME",
      "TELEGRAM_WEBHOOK_SECRET",
      smtpUrlVariable,
      "EMAIL_FROM",
      unsubscribeSecretVariable,
    ]) {
      expect(channels, `web-ui.md channels section must document ${variable}`).toContain(variable)
    }

    for (const literal of ["quiet hours", "payload", "privacy"]) {
      expect(channels, `web-ui.md channels section must document ${literal}`).toContain(literal)
    }

    for (const literal of [
      "Status: accepted",
      "notification_deliveries",
      "VAPID",
      "quiet hours",
      "List-Unsubscribe",
      "410",
      "rollback",
    ]) {
      expect(adr, `the notification channels ADR must contain ${literal}`).toContain(literal)
    }
  })

  it("documents the notification settings page and the notification settings ADR", () => {
    const adr = readDoc("docs/adr/2026-11-30-notification-settings-page.md")
    expect(adr).toContain("Status: accepted")
    expect(adr).toContain("Supersedes: 2026-11-28-notification-channels.md decision 8")

    const channelsAdr = readDoc("docs/adr/2026-11-28-notification-channels.md")
    expect(channelsAdr).toContain("Amended by: 2026-11-30-notification-settings-page.md")

    const webUi = readDoc("docs/development/web-ui.md")
    expect(webUi).toContain("Настройки уведомлений")
    expect(readDoc("docs/capabilities/web-notifications.md")).toContain("event multi-select")
    expect(readDoc("docs/capabilities/web-settings.md")).toContain("PATCH /api/auth/me")
  })

  it("documents the instance administrator and the AI agent team (the agent-team ADR)", () => {
    const adr = readDoc("docs/adr/2026-11-29-intentra-administrator-and-agent-team.md")
    const overview = readDoc("docs/architecture/overview.md")
    const index = readDoc("docs/capabilities/index.md")
    const changelog = readDoc("CHANGELOG.md")

    expect(adr).toContain("Status: accepted")
    for (const decision of ["D1", "D2", "D3", "D4", "D5", "D6", "D7", "D8"]) {
      expect(adr, `the agent-team ADR must record ${decision}`).toContain(decision)
    }
    for (const literal of [
      "Scoped verification policy",
      "does not bypass membership",
      "last-owner guard",
      "## Rollback",
      "0008_agent_catalog.down.sql",
      "48 KB",
      "no agent section",
      "reads and writes",
      "stays wired and in use",
    ]) {
      expect(adr, `the agent-team ADR must contain ${literal}`).toContain(literal)
    }

    for (const literal of [
      "agent and skill catalogue",
      "selects an agent",
      "skills_list",
      "full unit/integration suite",
      "requireAdmin",
      "project_members",
      "no agent section",
    ]) {
      expect(overview, `overview must describe ${literal}`).toContain(literal)
    }

    expect(index).toContain("AI agent team:")
    expect(index).toContain("exec vitest run agents-admin agents-orchestration agents-seed prompt")
    expect(index).toContain("../adr/2026-11-29-intentra-administrator-and-agent-team.md")
    expect(changelog).toContain("AI agent team")
    expect(changelog).toContain("docs/adr/2026-11-29-intentra-administrator-and-agent-team.md")
  })

  it("names only existing paths in the AI agent team capability row", () => {
    const index = readDoc("docs/capabilities/index.md")
    const row = index.split(/\r?\n/).find((line) => line.startsWith("| AI agent team:"))
    expect(row).toBeDefined()
    const paths = [...(row ?? "").matchAll(/`((?:apps|packages|crates|docs|scripts)\/[^`]+)`/g)].map(
      (match) => match[1] ?? "",
    )
    expect(paths.length).toBeGreaterThan(0)
    for (const path of paths) {
      expect(existsSync(join(repoRoot, path)), `${path} from the AI agent team row`).toBe(true)
    }
  })

  it("records the intent priority capability in the map and the ADR", () => {
    const index = readDoc("docs/capabilities/index.md")
    const adr = readDoc("docs/adr/2026-12-05-intent-priority-queue.md")
    const overview = readDoc("docs/architecture/overview.md")
    const changelog = readDoc("CHANGELOG.md")

    expect(index).toContain("| Intent priority:")
    expect(adr).toContain("# 2026-12-05: Intent priority in the runner queue")
    expect(adr).toContain("Status: accepted")
    expect(adr).toContain("## Rollback")
    expect(changelog).toContain("docs/adr/2026-12-05-intent-priority-queue.md")
    expect(overview.replace(/\s+/g, " ")).toContain("higher intent priority first")

    const row = index.split(/\r?\n/).find((line) => line.startsWith("| Intent priority:"))
    expect(row).toBeDefined()
    expect(row).toContain("docs/adr/2026-12-05-intent-priority-queue.md")
    const paths = [...(row ?? "").matchAll(/`((?:apps|packages|docs)\/[^`]+)`/g)].map(
      (match) => match[1] ?? "",
    )
    expect(paths.length).toBeGreaterThan(0)
    for (const path of paths) {
      expect(existsSync(join(repoRoot, path)), `${path} from the Intent priority row`).toBe(true)
    }
    expect(existsSync(join(repoRoot, "docs/adr/2026-12-05-intent-priority-queue.md"))).toBe(true)
  })

  it("records the intent index priority and author in the ADR and points the index to Work", () => {
    const capability = readDoc("docs/capabilities/web-intent-workspace.md")
    const adr = readDoc("docs/adr/2026-12-06-intent-index-priority-author.md")
    const webUi = readDoc("docs/development/web-ui.md")
    const changelog = readDoc("CHANGELOG.md")

    for (const literal of [
      "# 2026-12-06: Intent index priority and author",
      "Status: accepted",
      "Supersedes: 2026-11-30-intent-index-list-model.md",
      "## Rollback",
    ]) {
      expect(adr).toContain(literal)
    }
    expect(capability).toContain("## Intent index")
    expect(capability).toContain("web-app-shell.md")
    expect(capability).toContain("apps/web/src/pages/intentList.ts")
    for (const retired of [
      "apps/web/src/pages/IntentsPage.tsx",
      "apps/web/src/components/IntentCreateDialog.test.tsx",
      "apps/web/e2e/pulse-intents.spec.ts",
    ]) {
      expect(capability, `web-intent-workspace.md must not name ${retired}`).not.toContain(retired)
    }
    expect(webUi).toContain("| `/work` (`?workspace=`, `?project=`, `?segment=`) |")
    expect(changelog).toContain("docs/adr/2026-12-06-intent-index-priority-author.md")
  })

  it("records the workspace model, the projection and the rollback note", () => {
    const index = readDoc("docs/capabilities/index.md")
    const adr = readDoc("docs/adr/2026-12-09-workspace-membership.md")
    const overview = readDoc("docs/architecture/overview.md")
    const projectWorkspace = readDoc("docs/capabilities/web-project-workspace.md")

    expect(index).toContain("| Workspace model:")
    expect(adr).toContain("## Rollback")
    expect(adr).toContain("workspace_members is the source of truth")
    expect(adr).toContain("apps/api/drizzle/rollback/0015_workspace_model.down.sql")
    expect(adr).toContain("Access widens inside the workspace")
    expect(overview).toContain("workspace_members")
    expect(overview).toContain("read-only derived view")
    expect(overview).toContain("POST /api/workspaces")
    expect(projectWorkspace).toContain("workspace membership")

    const row = index.split(/\r?\n/).find((line) => line.startsWith("| Workspace model:"))
    expect(row).toBeDefined()
    const paths = [...(row ?? "").matchAll(/`((?:apps|packages|docs)\/[^`]+)`/g)].map(
      (match) => match[1] ?? "",
    )
    expect(paths.length).toBeGreaterThan(0)
    for (const path of paths) {
      expect(existsSync(join(repoRoot, path)), `${path} from the workspace row`).toBe(true)
    }
    expect(existsSync(join(repoRoot, "docs/adr/2026-12-09-workspace-membership.md"))).toBe(true)
  })

  it("documents the batched questions and the runner protocol", () => {
    const adrPath = "docs/adr/2026-12-11-batched-questions-and-runner-protocol.md"
    const adr = readDoc(adrPath)
    const index = readDoc("docs/capabilities/index.md")
    const changelog = readDoc("CHANGELOG.md")

    expect(existsSync(join(repoRoot, adrPath)), `${adrPath} must exist`).toBe(true)
    expect(adr).toContain("# 2026-12-11: Batched questions and the runner protocol")
    for (const literal of [
      "Accepted",
      "batchId",
      "/api/intents/{id}/answers",
      "0017",
      "question.batch_created",
      "question.batch_answered",
      "job.question",
      "job-answer-batch.json",
      "## Rollback",
    ]) {
      expect(adr, `the batched questions ADR must record ${literal}`).toContain(literal)
    }

    const rowOf = (prefix: string): string => {
      const row = index.split(/\r?\n/).find((line) => line.startsWith(prefix))
      expect(row, `the ${prefix} row is missing`).toBeDefined()
      return row ?? ""
    }

    const grill = rowOf("| Intent grill:")
    for (const literal of [
      "asks every material question in one `user-question/ask` call with the scope question first",
      "one `batchId` groups the questions",
      "rejects a partial batch",
      "`question.batch_created`/`question.batch_answered`",
      "`apps/api/test/answers-batch.test.ts`",
      "../adr/2026-12-11-batched-questions-and-runner-protocol.md",
    ]) {
      expect(grill, `the Intent grill row must record ${literal}`).toContain(literal)
    }

    const scope = rowOf("| Intent scope:")
    for (const literal of [
      "the typed `projectKeys` answer is written through `POST /api/intents/{id}/answers` in the same transaction as the decisions",
      "`no projects`",
      "`apps/api/test/answers-batch.test.ts`",
    ]) {
      expect(scope, `the Intent scope row must record ${literal}`).toContain(literal)
    }

    expect(changelog).toContain("[Unreleased]")
    expect(changelog).toContain("0017")
    expect(changelog).toContain(adrPath)
  })

  it("keeps the relative links of the documented files intact", () => {
    const docs = [
      "docs/adr/2026-11-29-intentra-administrator-and-agent-team.md",
      "docs/adr/2026-12-05-orchestrator-work-type-pipelines.md",
      "docs/adr/2026-12-12-single-intent-screen-and-journal.md",
      "docs/architecture/overview.md",
      "docs/capabilities/index.md",
      "docs/capabilities/web-app-shell.md",
      "docs/capabilities/web-design-system.md",
      "docs/capabilities/web-intent-workspace.md",
      "docs/capabilities/web-notifications.md",
      "docs/capabilities/web-pwa.md",
      "CHANGELOG.md",
      "docs/operations/idp.md",
      "docs/runbook.md",
    ]
    const missing: string[] = []
    for (const file of docs) {
      for (const match of readDoc(file).matchAll(/\]\(([^)\s]+)\)/g)) {
        const target = match[1]?.split("#")[0]
        if (target === undefined || target === "" || /^[a-z]+:/i.test(target)) continue
        if (!existsSync(resolve(join(repoRoot, dirname(file)), target))) {
          missing.push(`${file} -> ${target}`)
        }
      }
    }
    expect(missing).toEqual([])
  })

  it("records the intent workflows and the research report in the capability map", () => {
    const index = readDoc("docs/capabilities/index.md")
    const overview = readDoc("docs/architecture/overview.md")
    expect(index).toContain("| Intent workflows:")
    expect(index).toContain("../architecture/overview.md")
    for (const literal of [
      "quick-fix",
      "bugfix",
      "project-setup",
      "research",
      "docs/research/YYYY-MM-DD-<slug>.md",
    ]) {
      expect(overview, `overview must describe ${literal}`).toContain(literal)
    }
    const row = index.split(/\r?\n/).find((line) => line.startsWith("| Intent workflows:"))
    expect(row).toBeDefined()
    const paths = [...(row ?? "").matchAll(/`((?:apps|packages)\/[^`]+)`/g)].map(
      (match) => match[1] ?? "",
    )
    expect(paths.length).toBeGreaterThan(0)
    for (const path of paths) {
      expect(existsSync(join(repoRoot, path)), `${path} from the intent workflows row`).toBe(true)
    }
  })

  it("records the task workflows in the capability map", () => {
    const index = readDoc("docs/capabilities/index.md")
    const lines = index.split(/\r?\n/)
    expect(index).toContain("| Task workflows:")
    const row = lines.find((line) => line.startsWith("| Task workflows:"))
    const intentGates = lines.find((line) => line.startsWith("| Intent gates:"))
    const handoff = lines.find((line) => line.startsWith("| Stage hand-off:"))
    expect(intentGates).toContain(
      "reopens the task workflow of the tasks whose acceptance covers the blocking findings of the current pass",
    )
    expect(intentGates).toContain("carried finding from an earlier pass does not reopen a task")
    expect(handoff).toContain("quick-fix build variant")
    const paths = [...(row ?? "").matchAll(/`((?:apps|packages)\/[^`]+)`/g)].map(
      (match) => match[1] ?? "",
    )
    expect(paths.length).toBeGreaterThan(0)
    for (const path of paths) {
      expect(existsSync(join(repoRoot, path)), `${path} from the task workflows row`).toBe(true)
    }
  })

  it("records the intents index in the capability map and the intents index ADR", () => {
    const capability = readDoc("docs/capabilities/web-intent-workspace.md")
    const adr = readDoc("docs/adr/2026-11-30-intent-index-list-model.md")

    expect(capability).toContain("## Intent index")
    for (const path of [
      "apps/web/src/pages/intentList.ts",
      "apps/web/src/pages/intentList.test.ts",
    ]) {
      expect(capability, `web-intent-workspace.md must name ${path}`).toContain(path)
    }
    for (const retired of [
      "apps/web/src/pages/IntentsPage.tsx",
      "apps/web/src/pages/IntentsPage.test.tsx",
      "apps/web/src/components/IntentCreateDialog.test.tsx",
      "apps/web/e2e/pulse-intents.spec.ts",
    ]) {
      expect(capability, `web-intent-workspace.md must not name ${retired}`).not.toContain(retired)
    }
    expect(adr).toContain("Status: accepted")
    expect(adr).toContain("Supersedes: 2026-11-27-pulse-screen-data-flow.md decision 5")
  })

  it("records the work-type pipelines, the discussion before start and the dated ADR rule", () => {
    const adrPath = "docs/adr/2026-12-05-orchestrator-work-type-pipelines.md"
    const adr = readDoc(adrPath)
    const index = readDoc("docs/capabilities/index.md")
    const overview = readDoc("docs/architecture/overview.md")
    const changelog = readDoc("CHANGELOG.md")

    expect(adr).toContain("# 2026-12-05: Orchestrator work-type pipelines")
    for (const section of [
      "Status: accepted",
      "## Context",
      "## Decision",
      "## Consequences",
      "## Rejected alternatives",
      "## Rollback",
    ]) {
      expect(adr, `the pipelines ADR must contain ${section}`).toContain(section)
    }
    for (const literal of [
      "workflow",
      "task_runs",
      "discuss",
      "dropped",
      "docs/adr/YYYY-MM-DD-topic.md",
    ]) {
      expect(adr, `the pipelines ADR must describe ${literal}`).toContain(literal)
    }

    expect(index).toContain("../adr/2026-12-05-orchestrator-work-type-pipelines.md")
    for (const prefix of ["| Intent workflows:", "| Research intents:", "| Intent grill:"]) {
      const row = index.split(/\r?\n/).find((line) => line.startsWith(prefix))
      expect(row, `${prefix} row is missing`).toBeDefined()
      const paths = [...(row ?? "").matchAll(/`((?:apps|packages)\/[^`]+)`/g)].map(
        (match) => match[1] ?? "",
      )
      expect(paths.length, `${prefix} row names no code path`).toBeGreaterThan(0)
      for (const path of paths) {
        expect(existsSync(join(repoRoot, path)), `${path} from the ${prefix} row`).toBe(true)
      }
    }
    for (const literal of [
      "GET /api/workflows",
      "task_runs",
      "awaiting_acceptance",
      "dropped",
      "discuss",
      "docs/adr/YYYY-MM-DD-topic.md",
    ]) {
      expect(overview, `overview must describe ${literal}`).toContain(literal)
    }
    for (const literal of [
      "in the Intentra prompts and agent seeds",
      "at the attempt cap the stage fails",
      "blocks the stage for a human resume",
    ]) {
      expect(overview, `overview must state ${literal}`).toContain(literal)
    }
    for (const pattern of [
      /reopens the stage before\s+`review`: `build` for an intent with a build stage/,
      /`research` for a research\s+intent, so the report is rewritten/,
      /closes\s+the findings and starts acceptance/,
      /carries its findings and reopens the stage before `review` with the findings of its latest\s+pass, `build` or `research`/,
      /Each review job sees the changed files of its task/,
      /stores one finding per AC and class in a review pass/,
    ]) {
      expect(overview, `overview must state ${pattern}`).toMatch(pattern)
    }
    for (const pattern of [
      /reopens build\s+only for the tasks/,
      /carries its findings and reopens the build/,
    ]) {
      expect(overview, `overview must not claim ${pattern}`).not.toMatch(pattern)
    }
    for (const literal of [
      "fails the card schema and retries with the rejection note",
      "agent seeds state the same rule",
    ]) {
      expect(adr, `ADR must state ${literal}`).toContain(literal)
    }
    expect(changelog).toContain("Intentra prompts and agent seeds carry the same")
    expect(changelog).toContain("docs/adr/2026-12-05-orchestrator-work-type-pipelines.md")

    for (const [file, text] of [
      ["docs/capabilities/index.md", index],
      ["docs/capabilities/web-app-shell.md", readDoc("docs/capabilities/web-app-shell.md")],
      ["docs/capabilities/web-design-system.md", readDoc("docs/capabilities/web-design-system.md")],
      [
        "docs/capabilities/web-intent-workspace.md",
        readDoc("docs/capabilities/web-intent-workspace.md"),
      ],
      ["docs/capabilities/web-notifications.md", readDoc("docs/capabilities/web-notifications.md")],
      ["docs/capabilities/web-pwa.md", readDoc("docs/capabilities/web-pwa.md")],
      ["docs/architecture/overview.md", overview],
      ["CHANGELOG.md", changelog],
    ] as const) {
      expect(text, `${file} must have no numeric ADR reference`).not.toMatch(
        /adr\/0\d{3}-|ADR[- ]?0\d{3}/,
      )
    }
  })

  it("records the intent scope, the workspace settings and the 0016 window", () => {
    const changelog = readDoc("CHANGELOG.md")
    const deploy = readDoc("docs/operations/deploy.md")
    const index = readDoc("docs/capabilities/index.md")
    const overview = readDoc("docs/architecture/overview.md")
    const adrPath = "docs/adr/2026-12-10-intent-scope-and-workspace-settings.md"
    const adr = readDoc(adrPath)

    for (const literal of [
      "[Unreleased]",
      "0015",
      "project_members",
      "read-only",
      "0016",
      "lock_timeout",
      "workspace_invitations",
      "Intent scope",
      "Workspace model",
      "reservedInteractiveShare",
      "stale_at",
    ]) {
      expect(
        [changelog, deploy, index, adr].some((text) => text.includes(literal)),
        `the AC-22 literal ${literal} must appear in the documents`,
      ).toBe(true)
    }

    expect(changelog).toContain("[Unreleased]")
    for (const literal of [
      "0015",
      "0016",
      "lock_timeout",
      "read-only",
      "project_members",
      "workspace_invitations",
      "reservedInteractiveShare",
      "stale_at",
      adrPath,
    ]) {
      expect(changelog, `CHANGELOG.md must record ${literal}`).toContain(literal)
    }

    for (const literal of [
      "0015",
      "0016",
      "0017",
      "lock_timeout",
      "read-only",
      "pre/0016",
      "one million",
      "ACCESS EXCLUSIVE",
      "statement_timeout = '0'",
    ]) {
      expect(deploy, `deploy.md must record ${literal}`).toContain(literal)
    }

    const rowOf = (prefix: string): string => {
      const row = index.split(/\r?\n/).find((line) => line.startsWith(prefix))
      expect(row, `the ${prefix} row is missing`).toBeDefined()
      return row ?? ""
    }

    const intentScope = rowOf("| Intent scope:")
    for (const literal of [
      "an intent belongs to one workspace and spans zero or more of its projects through `intent_projects`",
      "one workspace create seeds the ordered scope",
      "the anchor is optional",
      "the assistant asks the scope question first",
      "detail, list, today, notifications, search, memory and SSE carry the workspace id, key and project list",
      "| delivered |",
      "`packages/contracts/src/intent.ts`",
      "`apps/api/src/intents/service.ts`",
      "`apps/api/src/routes/workspaces.ts`",
      "`apps/api/src/read-models/`",
      "`apps/api/src/prompts/templates.ts`",
      "`apps/api/test/intent-scope.test.ts`",
      "`apps/api/test/prompts.test.ts`",
      "`apps/api/test/read-models.test.ts`",
      "`apps/api/test/notifications-sse.test.ts`",
      "`apps/api/test/migrate.test.ts`",
      `../adr/2026-12-10-intent-scope-and-workspace-settings.md`,
    ]) {
      expect(intentScope, `the Intent scope row must record ${literal}`).toContain(literal)
    }

    const workspaceModel = rowOf("| Workspace model:")
    for (const literal of [
      "membership (owner/editor/viewer) is the access boundary",
      "derived `project_members` view",
      "settings cover the name, the key rename and `reservedInteractiveShare`",
      "invitations live in `workspace_invitations` (email-bound or link, single use, hashed, 7 days)",
      "member change and removal carry the last-owner guard",
      "a missing key keeps it with `stale_at`",
      "the project member writes are removed",
      "| delivered |",
      "`packages/contracts/src/workspace.ts`",
      "`apps/api/src/routes/workspaces.ts`",
      "`apps/api/src/workspaces/invitations.ts`",
      "`apps/api/src/services/workspace-members.ts`",
      "`apps/api/src/orchestrator/bindings.ts`",
      "`apps/api/src/auth/rbac.ts`",
      "`apps/api/src/db/schema.ts`",
      "`apps/api/drizzle`",
      "`apps/api/test/workspaces.test.ts`",
      "`apps/api/test/workspace-invites.test.ts`",
      "`apps/api/test/workspace-guards.test.ts`",
      "`apps/api/test/workspace-members.test.ts`",
      "`apps/api/test/binding-sync.test.ts`",
      "`apps/api/test/members-compat.test.ts`",
      "`apps/api/test/rbac.test.ts`",
      "`apps/api/test/migrate.test.ts`",
      "../adr/2026-12-09-workspace-membership.md",
      `../adr/2026-12-10-intent-scope-and-workspace-settings.md`,
    ]) {
      expect(workspaceModel, `the Workspace model row must record ${literal}`).toContain(literal)
    }

    const scopeAt = index.indexOf("| Intent scope:")
    const grillAt = index.indexOf("| Intent grill:")
    expect(scopeAt).toBeGreaterThan(-1)
    expect(grillAt).toBeGreaterThan(scopeAt)

    expect(adr).toContain("# 2026-12-10: Intent scope as a project set, invitations and workspace settings")
    expect(adr).toContain("Accepted.")
    for (const section of ["## Context", "## Decision", "## Consequences", "## Alternatives", "## Rollback"]) {
      expect(adr, `the ADR must contain ${section}`).toContain(section)
    }
    for (const decision of ["D-1.", "D-5.", "D-7.", "D-8.", "D-10.", "D-11.", "D-12."]) {
      expect(adr, `the ADR must record ${decision}`).toContain(decision)
    }
    for (const literal of [
      "intent_projects",
      "workspace_invitations",
      "reservedInteractiveShare",
      "stale_at",
      "project_members",
      "read-only",
      "0016",
      "0017",
      "Expand, then contract",
      "offers at once",
    ]) {
      expect(adr, `the ADR must record ${literal}`).toContain(literal)
    }
    expect(existsSync(join(repoRoot, adrPath))).toBe(true)

    for (const literal of [
      "intent_projects",
      "workspace_invitations",
      "Decisions carry their workspace",
      "temporary fallback",
      "project_members",
      "read-only derived view",
      "`DELETE` handlers are removed",
      "allowed workspaces",
      "project-less event",
    ]) {
      expect(overview, `the overview must record ${literal}`).toContain(literal)
    }
  })

  it("documents the agent commit message rule", () => {
    const agents = readDoc("AGENTS.md")
    const sectionAt = agents.indexOf("## Commit messages")
    expect(sectionAt).toBeGreaterThan(-1)
    const sectionEnd = agents.indexOf("\n## ", sectionAt + 1)
    const section = agents.slice(sectionAt, sectionEnd === -1 ? undefined : sectionEnd)

    const compactSection = section.replace(/\s+/g, " ")
    for (const role of ["lead", "teammate", "subagent", "board-task stage"]) {
      expect(compactSection, `the commit message rule must apply to ${role} agents`).toContain(
        role,
      )
    }
    for (const literal of [
      "taskId: description",
      "Made-by: Intentra",
      "English",
      "actual changed code",
      "pipeline stage name",
      "task label",
      "intentra",
      "new commits only",
      "no history rewrite",
      "git hook",
      "CI check",
    ]) {
      expect(section, `the commit message rule must state ${literal}`).toContain(literal)
    }
    for (const literal of [
      "only when a task identifier exists",
      "absent, empty or whitespace-only",
      "omit the prefix and the leading colon",
      "description alone",
    ]) {
      expect(compactSection, `the commit message rule must state ${literal}`).toContain(literal)
    }
  })

  it("documents the runner commit message format in the capability map", () => {
    const index = readDoc("docs/capabilities/index.md")
    const adrPath = "docs/adr/2026-12-19-commit-message-format.md"
    const adr = readDoc(adrPath)
    const overview = readDoc("docs/architecture/overview.md")

    expect(existsSync(join(repoRoot, adrPath)), `${adrPath} must exist`).toBe(true)
    expect(adr).toContain("# 2026-12-19: Commit message format")
    expect(adr).toContain("Status: accepted")
    for (const literal of [
      "`taskId: description`",
      "`Made-by: Intentra`",
      "agent changes",
      "task merges",
      "base sync",
      "conflict resolution",
      "resolver summary",
      "agent instructions",
      "runner code only",
      "new commits only",
      "## Rollback",
    ]) {
      expect(adr, `the commit message ADR must record ${literal}`).toContain(literal)
    }

    const row = index.split(/\r?\n/).find((line) => line.startsWith("| Commit messages:"))
    expect(row, "the Commit messages capability row is missing").toBeDefined()
    for (const literal of [
      "Intentra commits describe the actual change in English, use the task identifier when present, and end with the `Made-by: Intentra` trailer",
      "`taskId: description`",
      "agent commits",
      "clean task merges",
      "base sync merges",
      "conflict resolutions",
      "`crates/runner-core/src/git.rs`",
      "`crates/runner-core/tests/commit_messages.rs`",
      "../adr/2026-12-19-commit-message-format.md",
    ]) {
      expect(row ?? "", `the Commit messages row must record ${literal}`).toContain(literal)
    }
    const paths = [...(row ?? "").matchAll(/`((?:apps|packages|crates|docs|scripts)\/[^`]+)`/g)].map(
      (match) => match[1] ?? "",
    )
    expect(paths.length).toBeGreaterThan(0)
    for (const path of paths) {
      expect(existsSync(join(repoRoot, path)), `${path} from the Commit messages row`).toBe(true)
    }

    const compactOverview = overview.replace(/\s+/g, " ")
    for (const literal of [
      "`crates/runner-core/src/git.rs`",
      "`AGENTS.md`",
      "runner commit-message owner",
      "job result change summary",
      "base change summary",
      "resolver summary",
      "conflict resolution",
    ]) {
      expect(compactOverview, `the architecture overview must record ${literal}`).toContain(
        literal,
      )
    }
  })
})
