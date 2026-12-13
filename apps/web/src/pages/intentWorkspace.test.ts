import { describe, expect, it } from "vitest"
import type { Job, MeContext, Plan, PlanTask, Stage, Verdict, Workflow } from "../api/types"
import { alphaContextProject, intentId, meContext } from "../test/fixtures"
import {
  intentDots,
  intentTimeInState,
  projectRole,
  taskDots,
  taskState,
  verifyFailureReasons,
} from "./intentWorkspace"

const NOW = 1_000_000

const iso = (milliseconds: number): string => new Date(milliseconds).toISOString()

const task: PlanTask = {
  id: "web-ui",
  title: "Web UI",
  spec: "Все экраны §10.",
  dependsOn: [],
  paths: ["apps/web/src"],
  acceptance: ["AC-1"],
  reviewLens: "test-reviewer",
  stack: "typescript",
  workflow: "frontend",
}

const apiTask: PlanTask = { ...task, id: "api", title: "API", workflow: undefined }

const build: Job = {
  id: "job-build",
  intentId,
  stageId: null,
  runnerId: null,
  runtime: "dsh",
  status: "succeeded",
  payload: { kind: "build", taskId: "web-ui" },
  result: null,
  leaseUntil: null,
  attempt: 1,
  createdAt: "2026-01-01T00:00:00.000Z",
  startedAt: "2026-01-01T00:00:00.000Z",
  finishedAt: "2026-01-01T00:01:00.000Z",
}

const review: Job = {
  ...build,
  id: "job-review",
  status: "running",
  payload: { kind: "review", taskId: "web-ui" },
  finishedAt: null,
}

const verify: Job = {
  ...build,
  id: "job-verify",
  status: "failed",
  payload: { kind: "verify", taskId: "web-ui" },
  result: {
    report: {
      gates: [{ criterion: "build", status: "fail", durationMs: 5, exitCode: 1 }],
      claims: [
        { statement: "Интент хранится", status: "contradicted" },
        { statement: "Тесты зелёные", status: "fresh" },
      ],
      dodRows: [
        { dodRowId: "dod-1", status: "fail" },
        { dodRowId: "dod-2", status: "pass" },
      ],
    },
  },
  createdAt: "2026-01-01T00:02:00.000Z",
  startedAt: "2026-01-01T00:02:00.000Z",
  finishedAt: "2026-01-01T00:03:00.000Z",
}

const taskWorkflow: Workflow = {
  id: "feature-delivery",
  title: "Feature delivery",
  scope: "task",
  stages: [
    { id: "build", kind: "build", title: "Build" },
    { id: "verify", kind: "verify", title: "Verify" },
  ],
}

describe("intentWorkspace time and dots", () => {
  it("maps the intent time-in-state from the read model", () => {
    expect(
      intentTimeInState(
        {
          status: "building",
          createdAt: iso(0),
          acceptedAt: null,
          activeJob: { startedAt: iso(NOW - 42_000) },
          stages: [],
        },
        NOW,
        "ru",
      ),
    ).toEqual({ text: "00:42", titleKey: "intent.time.inState" })

    expect(
      intentTimeInState(
        {
          status: "accepted",
          createdAt: iso(0),
          acceptedAt: iso(NOW - 120_000),
          activeJob: null,
          stages: [],
        },
        NOW,
        "ru",
      ),
    ).toEqual({ text: "2 мин. назад", titleKey: "intent.time.finished" })

    expect(
      intentTimeInState(
        {
          status: "clarifying",
          createdAt: iso(NOW - 300_000),
          acceptedAt: null,
          activeJob: null,
          stages: [],
        },
        NOW,
        "ru",
      ),
    ).toEqual({ text: "5 мин. назад", titleKey: "intent.time.queued" })
  })

  it("maps the task dots including a regression", () => {
    expect(taskDots(task, [build], [])).toEqual(Array(10).fill("done"))

    expect(taskDots(task, [build, review], [])).toEqual([
      "done",
      "done",
      "done",
      "done",
      "done",
      "live",
      "queued",
      "queued",
      "queued",
      "queued",
    ])

    const queuedReview: Job = { ...review, status: "queued", startedAt: null }
    const changes: Verdict = {
      id: "verdict-1",
      jobId: review.id,
      role: "test-reviewer",
      decision: "changes",
      artifactSha256: "a".repeat(64),
      round: 2,
    }
    expect(taskDots(task, [build, queuedReview], [changes])[5]).toBe("regressed")
  })

  it("describes the current attempt after a rework round", () => {
    const firstBuild: Job = {
      ...build,
      id: "job-build-1",
      createdAt: "2026-01-01T00:00:00.000Z",
      finishedAt: "2026-01-01T00:01:00.000Z",
    }
    const firstReview: Job = {
      ...review,
      id: "job-review-1",
      status: "failed",
      createdAt: "2026-01-01T00:01:00.000Z",
      finishedAt: "2026-01-01T00:02:00.000Z",
    }
    const secondBuild: Job = {
      ...build,
      id: "job-build-2",
      createdAt: "2026-01-01T00:03:00.000Z",
      finishedAt: "2026-01-01T00:04:00.000Z",
    }
    const secondReview: Job = {
      ...review,
      id: "job-review-2",
      status: "succeeded",
      createdAt: "2026-01-01T00:04:00.000Z",
      finishedAt: "2026-01-01T00:05:00.000Z",
    }
    const changes: Verdict = {
      id: "verdict-1",
      jobId: firstReview.id,
      role: "test-reviewer",
      decision: "changes",
      artifactSha256: "a".repeat(64),
      round: 1,
    }
    const approve: Verdict = {
      ...changes,
      id: "verdict-2",
      jobId: secondReview.id,
      decision: "approve",
      round: 2,
    }

    expect(taskState(task, [firstBuild, firstReview], [changes])).toBe("regressed")
    expect(taskState(task, [firstBuild, firstReview, secondBuild, secondReview], [changes, approve])).toBe(
      "done",
    )
    expect(
      taskDots(task, [firstBuild, firstReview, secondBuild, secondReview], [changes, approve]),
    ).toEqual(Array(10).fill("done"))
  })

  it.each([
    {
      outcome: "a review the reviewers blocked",
      jobs: [
        build,
        {
          ...review,
          id: "job-review-blocked",
          status: "failed" as const,
          finishedAt: "2026-01-01T00:02:00.000Z",
        },
      ],
      verdicts: [
        {
          id: "verdict-block",
          jobId: "job-review-blocked",
          role: "test-reviewer",
          decision: "block" as const,
          artifactSha256: "a".repeat(64),
          round: 1,
        },
      ],
      state: "regressed",
      dots: [
        "done",
        "done",
        "done",
        "done",
        "done",
        "regressed",
        "queued",
        "queued",
        "queued",
        "queued",
      ],
    },
    {
      outcome: "a build that exhausted its retries",
      jobs: [{ ...build, status: "expired" as const }],
      verdicts: [],
      state: "failed",
      dots: Array<string>(10).fill("queued"),
    },
    {
      outcome: "a cancelled build",
      jobs: [{ ...build, status: "cancelled" as const }],
      verdicts: [],
      state: "failed",
      dots: Array<string>(10).fill("queued"),
    },
    {
      outcome: "an earlier expired build before a successful retry",
      jobs: [
        { ...build, id: "job-build-expired", status: "expired" as const },
        {
          ...build,
          id: "job-build-retry",
          createdAt: "2026-01-01T00:03:00.000Z",
          finishedAt: "2026-01-01T00:04:00.000Z",
        },
      ],
      verdicts: [],
      state: "done",
      dots: Array<string>(10).fill("done"),
    },
  ])("classifies $outcome as $state", ({ jobs, verdicts, state, dots }) => {
    expect(taskState(task, jobs, verdicts)).toBe(state)
    expect(taskDots(task, jobs, verdicts)).toEqual(dots)
  })

  it("keeps a task with a queued review live until the review runs", () => {
    const queued: Job = {
      ...review,
      id: "job-review-queued",
      status: "queued",
      startedAt: null,
      createdAt: "2026-01-01T00:02:00.000Z",
    }
    expect(taskState(task, [build, queued], [])).toBe("live")
    expect(taskDots(task, [build, queued], [])).toEqual([
      "done",
      "done",
      "done",
      "done",
      "done",
      "live",
      "queued",
      "queued",
      "queued",
      "queued",
    ])
  })

  it.each(["failed", "expired", "cancelled"] as const)(
    "fails a task whose latest review ended %s with no verdict",
    (status) => {
      const ended: Job = {
        ...review,
        id: "job-review-ended",
        status,
        createdAt: "2026-01-01T00:02:00.000Z",
        finishedAt: "2026-01-01T00:03:00.000Z",
      }
      expect(taskState(task, [build, ended], [])).toBe("failed")
      expect(taskDots(task, [build, ended], [])).toEqual([
        "done",
        "done",
        "done",
        "done",
        "done",
        "queued",
        "queued",
        "queued",
        "queued",
        "queued",
      ])
    },
  )

  it("keeps one live dot when a build stage runs with a live task", () => {
    const intake: Stage = {
      id: "stage-intake",
      intentId,
      kind: "intake",
      status: "succeeded",
      attempt: 1,
      startedAt: iso(0),
      finishedAt: iso(1),
      error: null,
    }
    const spec: Stage = { ...intake, id: "stage-spec", kind: "spec" }
    const critic: Stage = { ...intake, id: "stage-critic", kind: "spec_critic" }
    const planStage: Stage = { ...intake, id: "stage-plan", kind: "plan" }
    const buildStage: Stage = {
      ...intake,
      id: "stage-build",
      kind: "build",
      status: "running",
      finishedAt: null,
    }

    expect(
      intentDots({
        status: "building",
        stages: [intake, spec, critic, planStage, buildStage],
        gates: [],
        plan: { tasks: [task] },
        jobs: [{ ...build, status: "running", finishedAt: null }],
        verdicts: [],
      }),
    ).toEqual([
      "done",
      "done",
      "done",
      "live",
      "queued",
      "queued",
      "queued",
      "queued",
      "queued",
      "queued",
    ])
  })

  it("maps the intent dots including a regression", () => {
    const intake: Stage = {
      id: "stage-intake",
      intentId,
      kind: "intake",
      status: "succeeded",
      attempt: 1,
      startedAt: iso(0),
      finishedAt: iso(1),
      error: null,
    }
    const spec: Stage = { ...intake, id: "stage-spec", kind: "spec" }
    const critic: Stage = { ...intake, id: "stage-critic", kind: "spec_critic" }
    const planStage: Stage = { ...intake, id: "stage-plan", kind: "plan" }

    const apiBuild: Job = {
      ...build,
      id: "job-api-build",
      payload: { kind: "build", taskId: "api" },
    }
    const apiReview: Job = {
      ...review,
      id: "job-api-review",
      payload: { kind: "review", taskId: "api" },
      status: "queued",
      startedAt: null,
      finishedAt: null,
    }
    const apiVerdict: Verdict = {
      id: "verdict-api",
      jobId: apiReview.id,
      role: "test-reviewer",
      decision: "changes",
      artifactSha256: "a".repeat(64),
      round: 1,
    }
    const plan: Plan = { tasks: [task, apiTask] }

    expect(
      intentDots({
        status: "building",
        stages: [intake, spec, critic, planStage],
        gates: [],
        plan,
        jobs: [build, apiBuild, apiReview],
        verdicts: [apiVerdict],
      }),
    ).toEqual([
      "done",
      "done",
      "done",
      "done",
      "done",
      "regressed",
      "queued",
      "queued",
      "queued",
      "queued",
    ])
  })

  it("fails a task whose latest verify failed and keeps a clean verify done", () => {
    expect(taskState(task, [build, verify], [], taskWorkflow)).toBe("failed")

    const clean: Job = {
      ...verify,
      id: "job-verify-clean",
      status: "succeeded",
      result: { report: { gates: [], claims: [], dodRows: [] } },
    }
    expect(taskState(task, [build, clean], [], taskWorkflow)).toBe("done")
  })
})

describe("verify failure reasons", () => {
  it("maps every failed claim, DoD row and gate of the latest verify report", () => {
    expect(verifyFailureReasons("web-ui", [build, verify])).toEqual([
      { kind: "claim", statement: "Интент хранится" },
      { kind: "dodRow", dodRowId: "dod-1" },
      { kind: "gate", criterion: "build" },
    ])
  })

  const malformed: ReadonlyArray<[string, Record<string, unknown> | null]> = [
    ["a clean report", { report: { gates: [], claims: [], dodRows: [] } }],
    ["a missing report", {}],
    ["a non-object report", { report: "ok" }],
    ["a report without every array", { report: { gates: [] } }],
    ["a report with a non-array claims field", { report: { claims: "none", gates: [] } }],
    [
      "entries without the reason fields",
      {
        report: {
          gates: [{ status: "fail" }],
          claims: [{ status: "contradicted" }, { statement: "Тесты зелёные", status: "fresh" }],
          dodRows: [{ status: "fail" }, null],
        },
      },
    ],
    ["a null result", null],
  ]

  it.each(malformed)("ignores %s instead of failing the screen", (_label, result) => {
    expect(verifyFailureReasons("web-ui", [{ ...verify, result }])).toEqual([])
  })

  it("ignores a contradicted claim when the verify did not fail", () => {
    const succeeded: Job = {
      ...verify,
      status: "succeeded",
      result: {
        report: {
          gates: [],
          claims: [{ statement: "Интент хранится", status: "contradicted" }],
          dodRows: [],
        },
      },
    }
    expect(verifyFailureReasons("web-ui", [succeeded])).toEqual([])
  })

  it("reads only the latest verify job", () => {
    const clean: Job = {
      ...verify,
      id: "job-verify-clean",
      status: "succeeded",
      result: { report: { gates: [], claims: [], dodRows: [] } },
      createdAt: "2026-01-01T00:04:00.000Z",
      finishedAt: "2026-01-01T00:05:00.000Z",
    }
    expect(verifyFailureReasons("web-ui", [verify, clean])).toEqual([])
    expect(verifyFailureReasons("web-ui", [build])).toEqual([])
  })
})

describe("role resolution", () => {
  const anchoredProject: MeContext["projects"][number] = {
    ...alphaContextProject,
    role: "owner",
  }

  const editorContext: MeContext = {
    user: { ...meContext.user, locale: "ru", theme: "dark", activeWorkspace: null },
    workspaces: [{ key: "demo-ws", name: "Demo workspace", role: "editor", projectCount: 0 }],
    activeWorkspace: { key: "demo-ws", name: "Demo workspace", role: "editor", projectCount: 0 },
    activeProject: null,
    projects: [anchoredProject],
  }

  const viewerContext: MeContext = {
    ...editorContext,
    workspaces: [{ key: "demo-ws", name: "Demo workspace", role: "viewer", projectCount: 0 }],
    activeWorkspace: { key: "demo-ws", name: "Demo workspace", role: "viewer", projectCount: 0 },
  }

  it("resolves the role from the workspace key when the intent has no anchor", () => {
    expect(projectRole(editorContext, null, "demo-ws")).toBe("editor")
    expect(projectRole(viewerContext, null, "demo-ws")).toBe("viewer")
    expect(projectRole(editorContext, null, undefined)).toBeNull()
    expect(projectRole(editorContext, null, "absent-ws")).toBeNull()
    expect(projectRole(undefined, null, "demo-ws")).toBeNull()
    expect(projectRole(editorContext, anchoredProject.id, "demo-ws")).toBe("owner")
  })
})
