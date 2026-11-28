import { describe, expect, it } from "vitest"
import {
  acceptanceView,
  currentRailKind,
  formatElapsedClock,
  projectRole,
  selectedSpecVersion,
  stageTabPath,
} from "./intentWorkspace"
import {
  acceptanceEvidence,
  buildEvidence,
  intentOverview,
  meContext,
  projectId,
  specBundle,
  specVersionList,
} from "../test/fixtures"
import type { Evidence, IntentOverview, MeContext, SpecBundle, SpecVersion } from "../api/types"

const overview = intentOverview as unknown as IntentOverview
const evidence = acceptanceEvidence as unknown as Evidence
const bundle = specBundle as unknown as SpecBundle
const versions = specVersionList.items as unknown as SpecVersion[]
const context = meContext as unknown as MeContext

describe("intentWorkspace", () => {
  it("maps the API stage to the seven-node rail and its tab", () => {
    expect(currentRailKind(overview)).toBe("build")
    expect(stageTabPath("build")).toBe("build")
    expect(stageTabPath("verify")).toBe("build")
    expect(stageTabPath("review")).toBe("build")
    expect(stageTabPath("accept")).toBe("evidence")
    expect(stageTabPath("spec_critic")).toBe("critic")
    expect(stageTabPath("intake")).toBe("spec")
  })

  it("falls back to the last started stage and then intake", () => {
    expect(
      currentRailKind({
        ...overview,
        activeJob: null,
      }),
    ).toBe("build")
    expect(
      currentRailKind({
        ...overview,
        activeJob: null,
        stages: [],
      }),
    ).toBe("intake")
  })

  it.each([
    [0, "00:00"],
    [1_000, "00:01"],
    [61_000, "01:01"],
    [3_661_000, "1:01:01"],
  ])("formats %i ms of elapsed time as %s", (milliseconds, expected) => {
    expect(formatElapsedClock(milliseconds)).toBe(expected)
  })

  it("reads verified acceptance statuses per AC", () => {
    const view = acceptanceView(evidence, bundle)
    expect(view.source).toBe("verified")
    expect([view.met, view.total]).toEqual([1, 2])
    expect(view.rows.map((row) => [row.acId, row.status])).toEqual([
      ["AC-1", "passed"],
      ["AC-2", "pending"],
    ])
  })

  it("never marks a spec-bundle row as passed before verification", () => {
    const view = acceptanceView({ ...buildEvidence, acceptance: null } as unknown as Evidence, bundle)
    expect(view.source).toBe("spec")
    expect(view.rows.map((row) => row.status)).toEqual(bundle.requirements.map(() => "not-verified"))
  })

  it("falls back to the highest spec version when the selection is absent", () => {
    expect(selectedSpecVersion(versions, null)?.version).toBe(2)
    expect(selectedSpecVersion(versions, 1)?.version).toBe(1)
  })

  it("resolves the caller role from the me context", () => {
    expect(projectRole(context, projectId)).toBe("owner")
    expect(projectRole(undefined, projectId)).toBeNull()
  })
})
