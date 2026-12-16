import type { WorkAttention, WorkSegment, WorkView } from "@intentra/contracts"
import type { IntentStatus, IntentSummary, StageKindValue } from "../api/types"
import type { PriorityLevel } from "../ui/primitives/PriorityIcon"
import { intentTone } from "../ui/status"
import type { Tone } from "../ui/status"
import { groupOf } from "./intentList"
import type { IntentGroup } from "./intentList"

export type WorkSearch = {
  workspace?: string
  project?: string
  segment?: WorkSegment
}

export const WORK_SEGMENTS: readonly WorkSegment[] = [
  "all",
  "mine",
  "active",
  "queued",
  "done",
]

export const isWorkSegment = (value: unknown): value is WorkSegment =>
  typeof value === "string" && (WORK_SEGMENTS as readonly string[]).includes(value)

export const segmentOf = (value: unknown): WorkSegment => (isWorkSegment(value) ? value : "all")

export type WorkSearchResolution = {
  workspace: string
  project?: string
  segment?: WorkSegment
}

export const resolveWorkSearch = (input: {
  search: { workspace?: unknown; project?: unknown; segment?: unknown }
  workspaceKey: string
  contextProjectKeys: readonly string[]
  workProjectKeys: readonly string[] | undefined
  firstReadFailedOnProject: boolean
}): WorkSearchResolution | null => {
  const requestedWorkspace =
    typeof input.search.workspace === "string" && input.search.workspace !== ""
      ? input.search.workspace
      : undefined
  const workspaceNotCanonical = requestedWorkspace !== input.workspaceKey
  const segment = segmentOf(input.search.segment)
  const segmentNotCanonical = input.search.segment !== undefined && segment === "all"
  const project = typeof input.search.project === "string" ? input.search.project : undefined
  const projectUnknown =
    project !== undefined &&
    (!input.contextProjectKeys.includes(project) ||
      (input.workProjectKeys === undefined
        ? input.firstReadFailedOnProject
        : !input.workProjectKeys.includes(project)))
  if (!workspaceNotCanonical && !projectUnknown && !segmentNotCanonical) return null
  return {
    workspace: input.workspaceKey,
    ...(project === undefined || projectUnknown ? {} : { project }),
    ...(segment === "all" ? {} : { segment }),
  }
}

const TITLE_MAX_LENGTH = 200

export const titleFromStatement = (statement: string): string => {
  const collapsed = statement.replace(/\s+/g, " ").trim()
  if (collapsed === "") return ""
  const boundary = collapsed.search(/[.!?]\s/)
  const sentence = boundary === -1 ? collapsed : collapsed.slice(0, boundary + 1)
  const stripped = sentence.replace(/[.!?]+$/, "").trim()
  const title = stripped === "" ? collapsed : stripped
  return title.slice(0, TITLE_MAX_LENGTH).trim()
}

export type IntentBody = {
  group: IntentGroup
  priority: PriorityLevel
  projectKeys: string[]
  extraProjects: number
  timeIso: string
}

const timeIsoOf = (intent: IntentSummary, group: IntentGroup): string => {
  if (group === "done") return intent.acceptedAt ?? intent.createdAt
  if (group === "queued") return intent.createdAt
  return intent.activeSince
}

export const intentBodyOf = (intent: IntentSummary): IntentBody => {
  const projectKeys = intent.projects.map((project) => project.key)
  const group = groupOf(intent.status)
  return {
    group,
    priority: intent.priority,
    projectKeys,
    extraProjects: Math.max(0, projectKeys.length - 3),
    timeIso: timeIsoOf(intent, group),
  }
}

const STAGE_BY_STATUS: Partial<Record<IntentStatus, StageKindValue>> = {
  draft: "discuss",
  clarifying: "discuss",
  specified: "spec",
  critiqued: "spec_critic",
  planned: "plan",
  building: "build",
  verifying: "verify",
  awaiting_acceptance: "accept",
  accepted: "accept",
}

export type WorkRowState = {
  statusKey: string
  tone: Tone
  stageKey: string | null
}

/**
 * Work row state combines the intent status with the attention cards for that intent:
 * an open question waits for an answer, a failed gate is a failure, and a ready
 * acceptance is waiting for the human. The stage is rendered as a separate label.
 */
export const workRowState = (
  intent: Pick<IntentSummary, "id" | "status" | "stage"> & { pausedAt?: string | null },
  attention: readonly WorkAttention[],
): WorkRowState => {
  const cards = attention.filter((card) => card.intentId === intent.id)
  let statusKey = `intents.statuses.${intent.status}`
  let tone = intentTone(intent.status)

  if (intent.status === "planned") {
    statusKey = "work.rows.states.queued"
    tone = "info"
  }
  if (intent.pausedAt !== undefined && intent.pausedAt !== null) {
    statusKey = "work.rows.states.paused"
    tone = "neutral"
  }

  if (cards.some((card) => card.kind === "question")) {
    statusKey = "work.rows.states.question"
    tone = "warning"
  } else if (cards.some((card) => card.kind === "gate_failed")) {
    statusKey = "work.rows.states.gateFailed"
    tone = "danger"
  } else if (cards.some((card) => card.kind === "acceptance")) {
    statusKey = "intents.statuses.awaiting_acceptance"
    tone = "warning"
  }

  const stageKind = intent.stage?.kind ?? STAGE_BY_STATUS[intent.status]
  return {
    statusKey,
    tone,
    stageKey: stageKind === undefined ? null : `intent.rail.nodes.${stageKind}`,
  }
}

export const workspaceMarkOf = (name: string): string => {
  const words = name
    .trim()
    .split(/[\s-]+/)
    .filter((word) => word.length > 0)
  const first = Array.from(words[0] ?? "")
  if (words.length === 0) return ""
  if (words.length === 1) return first.slice(0, 2).join("").toUpperCase()
  const second = Array.from(words[1] ?? "")
  return `${first[0] ?? ""}${second[0] ?? ""}`.toUpperCase()
}

export type HeaderStatus = {
  questions: number
  acceptance: number
  freeRunners: number
}

export const headerStatus = (
  work: Pick<WorkView, "attention" | "queue">,
): HeaderStatus => ({
  questions: work.attention
    .filter((card) => card.kind === "question")
    .reduce((total, card) => total + card.questionCount, 0),
  acceptance: work.attention.filter((card) => card.kind === "acceptance").length,
  freeRunners: work.queue.runners.filter((runner) => runner.online && runner.free > 0).length,
})

export const attentionHref = (card: WorkAttention): string => {
  switch (card.kind) {
    case "question":
      return card.intentId === null || card.questionId === null
        ? "/work"
        : `/intents/${card.intentId}?q=${card.questionId}`
    case "acceptance":
      return card.intentId === null ? "/work" : `/intents/${card.intentId}?panel=acceptance`
    case "gate_failed": {
      if (card.intentId === null) return "/work"
      const base = `/intents/${card.intentId}?panel=execution`
      return card.taskId === null ? base : `${base}&task=${card.taskId}`
    }
    case "runner_offline":
      return card.runnerId === null ? "/runners" : `/runners?runner=${card.runnerId}`
    case "missing_runner": {
      const projectKey = card.projectKeys[0]
      return projectKey === undefined ? "/work" : `/projects/${projectKey}/runners`
    }
  }
}

const ATTENTION_ACTION_KEYS: Record<WorkAttention["kind"], string> = {
  question: "work.attention.actions.question",
  acceptance: "work.attention.actions.acceptance",
  gate_failed: "work.attention.actions.gateFailed",
  runner_offline: "work.attention.actions.runnerOffline",
  missing_runner: "work.attention.actions.missingRunner",
}

export const attentionActionKey = (kind: WorkAttention["kind"]): string =>
  ATTENTION_ACTION_KEYS[kind]

const ATTENTION_KIND_LABEL_KEYS: Record<WorkAttention["kind"], string> = {
  question: "work.attention.kinds.question",
  acceptance: "work.attention.kinds.acceptance",
  gate_failed: "work.attention.kinds.gateFailed",
  runner_offline: "work.attention.kinds.runnerOffline",
  missing_runner: "work.attention.kinds.missingRunner",
}

export const attentionKindLabelKey = (kind: WorkAttention["kind"]): string =>
  ATTENTION_KIND_LABEL_KEYS[kind]

export type AttentionSummary = {
  primary: WorkAttention | null
  questionCount: number
  remaining: number
  remainingKinds: WorkAttention["kind"][]
}

export const attentionSummaryOf = (attention: readonly WorkAttention[]): AttentionSummary => {
  const primary = attention.find((card) => card.kind === "question") ?? attention[0] ?? null
  const questionCount = attention
    .filter((card) => card.kind === "question")
    .reduce((total, card) => total + card.questionCount, 0)
  const rest = primary === null ? [] : attention.filter((card) => card !== primary)
  return {
    primary,
    questionCount,
    remaining: rest.length,
    remainingKinds: rest.map((card) => card.kind),
  }
}
