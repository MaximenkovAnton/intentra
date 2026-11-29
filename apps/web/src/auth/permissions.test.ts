import { describe, expect, it } from "vitest"
import { canEdit, canManage, manageRunner } from "./permissions"
import type { ProjectAccess } from "./permissions"

describe("role permissions", () => {
  const editCases: Array<[ProjectAccess | null, boolean]> = [
    [null, false],
    ["viewer", false],
    ["editor", true],
    ["owner", true],
  ]

  it.each(editCases)("canEdit(%s) is %s", (access, expected) => {
    expect(canEdit(access)).toBe(expected)
  })

  const manageCases: Array<[ProjectAccess | null, boolean]> = [
    [null, false],
    ["viewer", false],
    ["editor", false],
    ["owner", true],
  ]

  it.each(manageCases)("canManage(%s) is %s", (access, expected) => {
    expect(canManage(access)).toBe(expected)
  })

  it("manageRunner allows only the runner owner", () => {
    expect(manageRunner("user-1", "user-1")).toBe(true)
    expect(manageRunner("user-1", "user-2")).toBe(false)
    expect(manageRunner("user-1", undefined)).toBe(false)
  })
})
