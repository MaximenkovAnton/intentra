import { describe, expect, it } from "vitest"
import type { IntentDetail, PlanTask, Stage, Workflow } from "../api/types"
import { intentDetail, intentId, planWithTasks, workflowList } from "../test/fixtures"
import {
  intentWorkflowOf,
  orderedTaskSteps,
  taskWorkflowOf,
  workflowRail,
  workflowTitleKey,
} from "./intentWorkflow"

const stage = (
  kind: Stage["kind"],
  status: Stage["status"],
  startedAt: string | null,
  attempt = 1,
): Stage => ({
  id: `${kind}-${attempt}`,
  intentId,
  kind,
  status,
  attempt,
  startedAt,
  finishedAt: null,
  error: null,
})

const delivery = workflowList.items.find(
  (workflow) => workflow.scope === "intent" && workflow.id === "delivery",
) as Workflow

describe("intentWorkflow", () => {
  it("follows the catalog stage order", () => {
    const synthetic: Workflow = {
      id: "synthetic",
      title: "Synthetic",
      scope: "intent",
      stages: [
        { id: "research", kind: "research", title: "Research" },
        { id: "intake", kind: "intake", title: "Intake" },
      ],
    }
    expect(workflowRail(synthetic, []).steps.map((step) => step.kind)).toEqual([
      "research",
      "intake",
    ])
  })

  it("marks done, current and queued stages", () => {
    const rail = workflowRail(delivery, [
      stage("intake", "succeeded", "2026-01-01T00:00:00.000Z"),
      stage("spec", "succeeded", "2026-01-01T00:01:00.000Z"),
      stage("spec_critic", "running", "2026-01-01T00:02:00.000Z"),
    ])
    expect(rail.steps.map((step) => step.state)).toEqual([
      "done",
      "done",
      "current",
      "queued",
      "queued",
      "queued",
      "queued",
      "queued",
    ])
    expect(rail.position).toBe(3)
    expect(rail.total).toBe(8)
  })

  it("makes a reworked spec the current stage", () => {
    const rail = workflowRail(delivery, [
      stage("intake", "succeeded", "2026-01-01T00:00:00.000Z"),
      stage("spec", "succeeded", "2026-01-01T00:01:00.000Z", 1),
      stage("spec_critic", "failed", "2026-01-01T00:02:00.000Z"),
      stage("spec", "running", "2026-01-01T00:03:00.000Z", 2),
    ])
    expect(rail.steps.map((step) => step.state)).toEqual([
      "done",
      "current",
      "queued",
      "queued",
      "queued",
      "queued",
      "queued",
      "queued",
    ])
    expect(rail.position).toBe(2)
  })

  it("makes a reworked build the current stage", () => {
    const rail = workflowRail(delivery, [
      stage("intake", "succeeded", "2026-01-01T00:00:00.000Z"),
      stage("spec", "succeeded", "2026-01-01T00:01:00.000Z"),
      stage("spec_critic", "succeeded", "2026-01-01T00:02:00.000Z"),
      stage("plan", "succeeded", "2026-01-01T00:03:00.000Z"),
      stage("build", "succeeded", "2026-01-01T00:04:00.000Z", 1),
      stage("review", "failed", "2026-01-01T00:05:00.000Z"),
      stage("build", "running", "2026-01-01T00:06:00.000Z", 2),
    ])
    expect(rail.steps.map((step) => step.state)).toEqual([
      "done",
      "done",
      "done",
      "done",
      "current",
      "queued",
      "queued",
      "queued",
    ])
    expect(rail.position).toBe(5)
  })

  it("resolves the intent workflow from the catalog", () => {
    const detail = {
      ...intentDetail,
      intent: { ...intentDetail.intent, workflowId: "research" },
    } as unknown as IntentDetail
    expect(intentWorkflowOf(detail, workflowList)?.id).toBe("research")
    expect(
      intentWorkflowOf(
        {
          ...intentDetail,
          intent: { ...intentDetail.intent, workflowId: null },
        } as unknown as IntentDetail,
        workflowList,
      ),
    ).toBeNull()
  })

  it("resolves the task workflow and the honest fallback", () => {
    const task = planWithTasks.tasks[0] as PlanTask
    expect(taskWorkflowOf({ ...task, workflow: undefined }, workflowList)?.id).toBe(
      "feature-delivery",
    )
    expect(taskWorkflowOf({ ...task, workflow: "frontend" }, workflowList)).toBeNull()
    expect(workflowTitleKey("frontend")).toBe("intent.workflows.frontend")
  })

  it("falls back to the catalog title for an unknown workflow", () => {
    const catalog = {
      items: [
        ...workflowList.items,
        {
          id: "custom",
          title: "Custom flow",
          scope: "intent" as const,
          stages: [{ id: "intake", kind: "intake" as const, title: "Intake" }],
        },
      ],
    }
    const detail = {
      ...intentDetail,
      intent: { ...intentDetail.intent, workflowId: "custom" },
    } as unknown as IntentDetail
    expect(intentWorkflowOf(detail, catalog)?.title).toBe("Custom flow")
  })

  it("orders a task's jobs by its workflow", () => {
    const task = planWithTasks.tasks[0] as PlanTask
    const job = (id: string, kind: string, createdAt: string) => ({
      id,
      intentId,
      stageId: null,
      runnerId: null,
      runtime: "dsh",
      status: "succeeded" as const,
      payload: { kind, taskId: task.id },
      result: null,
      leaseUntil: null,
      attempt: 1,
      createdAt,
      startedAt: createdAt,
      finishedAt: createdAt,
    })
    const bugfix = taskWorkflowOf({ ...task, workflow: "bugfix" }, workflowList)
    expect(
      orderedTaskSteps(
        task.id,
        [
          job("build", "build", "2026-01-01T00:01:00.000Z"),
          job("review", "review", "2026-01-01T00:02:00.000Z"),
          job("reproduce", "reproduce", "2026-01-01T00:03:00.000Z"),
        ],
        bugfix,
      ).map((step) => step.kind),
    ).toEqual(["reproduce", "build", "review"])
  })
})
