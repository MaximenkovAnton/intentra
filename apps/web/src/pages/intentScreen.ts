import type {
  AcceptanceProjectCheck,
  PlanTask,
  ProjectRef,
  QueueView,
  RunnerGroupReason,
} from "@intentra/contracts"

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
