import { existsSync, readFileSync } from "node:fs"
import { resolve } from "node:path"
import { describe, expect, it } from "vitest"

const webRoot = existsSync(resolve(process.cwd(), "src/router.tsx"))
  ? process.cwd()
  : resolve(process.cwd(), "apps/web")

const read = (relative: string): string => readFileSync(resolve(webRoot, relative), "utf8")

describe("remaining surfaces boundary", () => {
  it("reads the workspace settings page from workspace data only", () => {
    const source = read("src/pages/WorkspaceSettingsPage.tsx")
    expect(source).toMatch(/\buseWorkspace\(/)
    expect(source).toMatch(/\buseWorkspaceMembers\(/)
    expect(source).not.toMatch(/\buseWork\b/)
    expect(source).not.toMatch(/\buseNotifications\b/)
    expect(source).not.toMatch(/\buseUnreadCount\b/)
    expect(source).toContain("../ui/primitives")
  })

  it("keeps the invite token in the fragment and in session storage", () => {
    const source = read("src/pages/InvitePage.tsx")
    expect(source).toContain("intentra.invite.token")
    expect(source).toContain("sessionStorage")
    expect(source).toContain("window.location.hash")
    expect(source).not.toMatch(/\buseSearch\b/)
    expect(source).not.toMatch(/location\.search/)
    expect(source).not.toMatch(/searchParams/)
  })

  it("renders the CLI page without an API module", () => {
    const source = read("src/pages/CliPage.tsx")
    expect(source).not.toMatch(/from "\.\.\/api\//)
    expect(source).not.toMatch(/from "\.\.\/\.\.\/api\//)
    expect(source).not.toMatch(/\bfetch\(/)
  })

  it("shows project access as inherited without a membership mutation", () => {
    const source = read("src/pages/ProjectMembersPage.tsx")
    expect(source).toContain("projects.access.inherited")
    expect(source).not.toMatch(/useAddMember|useRemoveMember|useUpdateWorkspaceMember/)
    expect(source).not.toMatch(/\.mutate\(/)
  })
})
