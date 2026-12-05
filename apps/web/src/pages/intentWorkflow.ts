import { readDiffSummary, readJobKind, readJobTaskId } from "../api/results"
import type { DiffSummary } from "../api/results"
import type {
  IntentDetail,
  Job,
  PlanTask,
  Stage,
  StageKindValue,
  Workflow,
  WorkflowList,
  WorkflowStage,
} from "../api/types"

export type RailState = "done" | "current" | "queued"

export type RailStep = {
  kind: StageKindValue
  title: string
  state: RailState
}

export type WorkflowRail = {
  steps: readonly RailStep[]
  position: number
  total: number
}

export type TaskStep = {
  id: string
  kind: string
  job: Job
  diff: DiffSummary | null
}

export const stageLabelKey = (kind: StageKindValue): string => `intent.rail.nodes.${kind}`

export const workflowTitleKey = (id: string): string => `intent.workflows.${id}`

const findWorkflow = (
  catalog: WorkflowList | undefined,
  scope: Workflow["scope"],
  id: string,
): Workflow | null => catalog?.items.find((item) => item.scope === scope && item.id === id) ?? null

export const intentWorkflowOf = (
  detail: IntentDetail | undefined,
  catalog: WorkflowList | undefined,
): Workflow | null => {
  const id = detail?.intent.workflowId
  return id === null || id === undefined ? null : findWorkflow(catalog, "intent", id)
}

export const taskWorkflowOf = (
  task: PlanTask,
  catalog: WorkflowList | undefined,
): Workflow | null => findWorkflow(catalog, "task", task.workflow ?? "feature-delivery")

const stageOf = (stages: readonly Stage[], kind: StageKindValue): Stage | undefined =>
  stages.findLast((stage) => stage.kind === kind)

export const workflowRail = (workflow: Workflow, stages: readonly Stage[]): WorkflowRail => {
  const current =
    workflow.stages.find((stage) => stageOf(stages, stage.kind)?.status === "running") ??
    workflow.stages.filter((stage) => stageOf(stages, stage.kind)?.startedAt != null).at(-1) ??
    workflow.stages.find((stage) => stageOf(stages, stage.kind)?.status !== "succeeded") ??
    workflow.stages.at(-1)
  const currentIndex = current === undefined ? -1 : workflow.stages.indexOf(current)
  const steps: RailStep[] = workflow.stages.map((stage: WorkflowStage, index: number) => ({
    kind: stage.kind,
    title: stage.title,
    state: index < currentIndex ? "done" : index === currentIndex ? "current" : "queued",
  }))
  return { steps, position: currentIndex + 1, total: workflow.stages.length }
}

const workflowRank = (workflow: Workflow): (kind: string | null) => number => {
  const order = new Map<StageKindValue, number>(
    workflow.stages.map((stage, index) => [stage.kind, index]),
  )
  return (kind) => {
    if (kind !== null) {
      const known = order.get(kind as StageKindValue)
      if (known !== undefined) return known
    }
    return kind === "review" ? workflow.stages.length : workflow.stages.length + 1
  }
}

const legacyRank = (kind: string | null): number =>
  kind === "build" ? 0 : kind === "review" ? 1 : 2

export const orderedTaskSteps = (
  taskId: string,
  jobs: readonly Job[],
  workflow: Workflow | null,
): TaskStep[] => {
  const rank = workflow === null ? legacyRank : workflowRank(workflow)
  return jobs
    .filter((job) => readJobTaskId(job.payload) === taskId)
    .sort(
      (left, right) =>
        rank(readJobKind(left.payload)) - rank(readJobKind(right.payload)) ||
        left.createdAt.localeCompare(right.createdAt),
    )
    .map((job) => ({
      id: job.id,
      kind: readJobKind(job.payload) ?? "",
      job,
      diff: readDiffSummary(job.result),
    }))
}
