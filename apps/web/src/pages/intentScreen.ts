import type {
  AcceptanceProjectCheck,
  PlanTask,
  ProjectRef,
  QueueView,
  RunnerGroupReason,
} from "@intentra/contracts"
import type { Job } from "../api/types"
import { readJobTaskId } from "../api/results"

export const INTENT_PANELS = [
  "spec",
  "plan",
  "execution",
  "checks",
  "files",
  "acceptance",
] as const

export type IntentPanel = (typeof INTENT_PANELS)[number]

export const isIntentPanel = (value: unknown): value is IntentPanel =>
  typeof value === "string" && (INTENT_PANELS as readonly string[]).includes(value)

export type IntentSearch = { q?: string; panel?: IntentPanel; task?: string }

export const parseIntentSearch = (search: Record<string, unknown>): IntentSearch => ({
  q: typeof search.q === "string" && search.q.trim() !== "" ? search.q.trim() : undefined,
  panel: isIntentPanel(search.panel) ? search.panel : undefined,
  task:
    typeof search.task === "string" && search.task.trim() !== "" ? search.task.trim() : undefined,
})

export const panelLabelKey = (panel: IntentPanel): string => `intentScreen.panels.${panel}`

export const projectGroups = (
  tasks: readonly PlanTask[],
  anchorProjectId: string | null,
): { projectId: string; tasks: PlanTask[] }[] => {
  const groups = new Map<string, PlanTask[]>()
  for (const task of tasks) {
    const projectId = task.projectId ?? anchorProjectId ?? "unassigned"
    const bucket = groups.get(projectId)
    if (bucket === undefined) groups.set(projectId, [task])
    else bucket.push(task)
  }
  return [...groups].map(([projectId, entries]) => ({ projectId, tasks: entries }))
}

export type LocalizedText = { key: string; vars: Record<string, string | number> }

export const acceptanceProjectText = (check: AcceptanceProjectCheck): LocalizedText => {
  if (check.state === "passed") return { key: "intentScreen.acceptance.passed", vars: {} }
  if (check.state === "waiting") {
    return check.reason === "no_runner"
      ? { key: "intentScreen.acceptance.noRunner", vars: { key: check.projectKey } }
      : { key: "intentScreen.acceptance.verifyPending", vars: {} }
  }
  return { key: "intentScreen.acceptance.verifyFailed", vars: {} }
}

export type IntentPrimaryAction = "answer" | "accept" | "start" | "pause" | "resume" | "retry"

export type IntentPrimaryState = {
  canAnswer: boolean
  canManage: boolean
  canStart: boolean
  terminal: boolean
  paused: boolean
  awaitingAcceptance: boolean
  stageFailed: boolean
  openQuestions: number
}

export const intentPrimaryAction = (state: IntentPrimaryState): IntentPrimaryAction | null => {
  if (state.terminal) return null
  if (state.openQuestions > 0 && state.canAnswer) return "answer"
  if (state.awaitingAcceptance && state.canManage) return "accept"
  if (state.canStart) return "start"
  if (!state.canAnswer) return null
  if (state.paused) return "resume"
  if (state.stageFailed) return "retry"
  return "pause"
}

export type QueuePosition = { position: number; reason: string }

export const queuePosition = (
  queue: QueueView | undefined,
  intentId: string,
): QueuePosition | null => {
  if (queue === undefined) return null
  for (const project of queue.projects) {
    const item = project.items.find((entry) => entry.intentId === intentId)
    if (item !== undefined) return { position: item.position, reason: item.reason }
  }
  return null
}

export const runnerGroupReasonKey = (reason: RunnerGroupReason): string =>
  `intentScreen.groups.reasons.${reason}`

export const projectKeyOf = (
  projects: readonly ProjectRef[],
  projectId: string | null,
): string => {
  if (projectId === null) return ""
  return projects.find((project) => project.id === projectId)?.key ?? projectId
}

export const projectNameOf = (
  projects: readonly ProjectRef[],
  projectId: string | null,
): string => {
  if (projectId === null) return ""
  return projects.find((project) => project.id === projectId)?.name ?? projectId
}

export const projectIdOfTask = (
  task: Pick<PlanTask, "projectId">,
  anchorProjectId: string | null,
): string | null => task.projectId ?? anchorProjectId ?? null

export const jobProjectId = (
  job: Job,
  tasks: readonly PlanTask[],
  anchorProjectId: string | null,
): string | null => {
  const payloadProjectId = job.payload.projectId
  if (typeof payloadProjectId === "string" && payloadProjectId !== "") return payloadProjectId
  const taskId = readJobTaskId(job.payload)
  if (taskId !== null) {
    const task = tasks.find((entry) => entry.id === taskId)
    if (task !== undefined) return projectIdOfTask(task, anchorProjectId)
  }
  return anchorProjectId
}

export type CriteriaGroup<Row> = {
  projectId: string | null
  projectKey: string | null
  rows: Row[]
}

type ProjectTaggedRow = {
  acId: string
  projectIds?: readonly string[]
  projectKeys?: readonly string[]
}

export const criteriaGroups = <Row extends ProjectTaggedRow>(
  rows: readonly Row[],
  tasks: readonly PlanTask[],
  anchorProjectId: string | null,
): CriteriaGroup<Row>[] => {
  // Fallback for payloads without API project fields: map the criterion through plan tasks.
  const projectByAcId = new Map<string, string | null>()
  for (const task of tasks) {
    const projectId = projectIdOfTask(task, anchorProjectId)
    for (const acId of task.acceptance) {
      if (!projectByAcId.has(acId)) projectByAcId.set(acId, projectId)
    }
  }
  const buckets = new Map<string, { projectKey: string | null; rows: Row[] }>()
  const unassigned: Row[] = []
  const push = (projectId: string, projectKey: string | null, row: Row) => {
    const bucket = buckets.get(projectId)
    if (bucket === undefined) {
      buckets.set(projectId, { projectKey, rows: [row] })
      return
    }
    bucket.rows.push(row)
    if (bucket.projectKey === null && projectKey !== null) bucket.projectKey = projectKey
  }
  for (const row of rows) {
    const apiIds = row.projectIds ?? []
    if (apiIds.length > 0) {
      const keys = row.projectKeys ?? []
      const seen = new Set<string>()
      for (let index = 0; index < apiIds.length; index += 1) {
        const projectId = apiIds[index]
        if (projectId === undefined || seen.has(projectId)) continue
        seen.add(projectId)
        push(projectId, keys[index] ?? null, row)
      }
      continue
    }
    const projectId = projectByAcId.get(row.acId) ?? null
    if (projectId === null) {
      unassigned.push(row)
      continue
    }
    push(projectId, null, row)
  }
  const groups: CriteriaGroup<Row>[] = [...buckets].map(([projectId, entry]) => ({
    projectId,
    projectKey: entry.projectKey,
    rows: entry.rows,
  }))
  if (unassigned.length > 0) groups.push({ projectId: null, projectKey: null, rows: unassigned })
  return groups
}

export type NowWhatInput = {
  terminal: boolean
  status: string
  paused: boolean
  openQuestions: number
  awaitingAcceptance: boolean
  stageFailed: boolean
  stageLabel: string | null
  taskTitle: string | null
  activeJob: boolean
  canStart: boolean
}

export const nowWhat = (input: NowWhatInput): LocalizedText => {
  if (input.openQuestions > 0) {
    return { key: "intentScreen.now.what.questions", vars: { count: input.openQuestions } }
  }
  if (input.terminal) {
    return input.status === "accepted"
      ? { key: "intentScreen.now.what.accepted", vars: {} }
      : { key: "intentScreen.now.what.closed", vars: {} }
  }
  if (input.paused) return { key: "intentScreen.now.what.paused", vars: {} }
  if (input.stageFailed) return { key: "intentScreen.now.what.failed", vars: {} }
  if (input.awaitingAcceptance) return { key: "intentScreen.now.what.awaiting", vars: {} }
  if (input.activeJob) {
    if (input.taskTitle !== null) {
      return { key: "intentScreen.now.what.task", vars: { task: input.taskTitle } }
    }
    if (input.stageLabel !== null) {
      return { key: "intentScreen.now.what.stage", vars: { stage: input.stageLabel } }
    }
    return { key: "intentScreen.now.what.active", vars: {} }
  }
  if (input.canStart) return { key: "intentScreen.now.what.draft", vars: {} }
  return { key: "intentScreen.now.what.idle", vars: {} }
}
