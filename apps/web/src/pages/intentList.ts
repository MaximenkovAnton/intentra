import { INTENT_PRIORITY_RANK } from "@intentra/contracts"
import type { TFunction } from "i18next"
import type { IntentStatus, IntentSummary, StageKindValue } from "../api/types"
import type { ProgressDotState } from "../ui/primitives/ProgressDots"

export type IntentGroup = "active" | "queued" | "done"

export const INTENT_GROUPS = ["active", "queued", "done"] as const

export type IntentsSearch = {
  q?: string
  status?: string
  project?: string
  stage?: StageKindValue
  author?: string
}

const GROUP_BY_STATUS: Record<IntentStatus, IntentGroup> = {
  draft: "queued",
  clarifying: "queued",
  specified: "queued",
  critiqued: "queued",
  planned: "queued",
  building: "active",
  verifying: "active",
  awaiting_acceptance: "active",
  accepted: "done",
  rejected: "done",
  cancelled: "done",
  dropped: "done",
}

export const groupOf = (status: IntentStatus): IntentGroup => GROUP_BY_STATUS[status]

export type IntentGroups = Record<IntentGroup, IntentSummary[]>

const timeOf = (value: string | null): number => {
  if (value === null) return 0
  const parsed = Date.parse(value)
  return Number.isNaN(parsed) ? 0 : parsed
}

const doneTime = (intent: IntentSummary): number =>
  intent.acceptedAt === null ? timeOf(intent.createdAt) : timeOf(intent.acceptedAt)

const acceptanceRank = (intent: IntentSummary): number => (intent.status === "accepted" ? 1 : 0)

const priorityRank = (intent: IntentSummary): number => INTENT_PRIORITY_RANK[intent.priority] ?? 1

const compareWithin = (group: IntentGroup) => (left: IntentSummary, right: IntentSummary) => {
  if (group === "active") {
    const byActive = timeOf(right.activeSince) - timeOf(left.activeSince)
    return byActive === 0 ? right.id.localeCompare(left.id) : byActive
  }
  if (group === "queued") {
    const byPriority = priorityRank(right) - priorityRank(left)
    if (byPriority !== 0) return byPriority
    const byCreated = timeOf(left.createdAt) - timeOf(right.createdAt)
    return byCreated === 0 ? left.id.localeCompare(right.id) : byCreated
  }
  const byAcceptance = acceptanceRank(right) - acceptanceRank(left)
  if (byAcceptance !== 0) return byAcceptance
  const byTime = doneTime(right) - doneTime(left)
  return byTime === 0 ? right.id.localeCompare(left.id) : byTime
}

export const groupIntents = (intents: readonly IntentSummary[]): IntentGroups => {
  const groups: IntentGroups = { active: [], queued: [], done: [] }
  for (const intent of intents) groups[groupOf(intent.status)].push(intent)
  for (const group of INTENT_GROUPS) groups[group].sort(compareWithin(group))
  return groups
}

export const allIntents = (groups: IntentGroups): IntentSummary[] =>
  INTENT_GROUPS.flatMap((group) => groups[group])

export const matchesQuery = (intent: IntentSummary, query: string): boolean => {
  const needle = query.trim().toLowerCase()
  return needle === "" || intent.title.toLowerCase().includes(needle)
}

export const matchesAuthor = (
  intent: IntentSummary,
  author: string | undefined,
  myId: string | undefined,
): boolean => {
  if (author === undefined || author === "me") return intent.author.userId === myId
  if (author === "all") return true
  return intent.author.userId === author
}

const PHASE_BEFORE: Record<StageKindValue, number> = {
  intake: 0,
  spec: 1,
  spec_critic: 1,
  plan: 2,
  build: 3,
  review: 3,
  verify: 7,
  accept: 8,
  discuss: 0,
  research: 1,
  reproduce: 1,
  tests: 3,
  docs: 3,
}

const PHASE_DONE: Record<StageKindValue, number> = {
  intake: 1,
  spec: 2,
  spec_critic: 2,
  plan: 3,
  build: 7,
  review: 7,
  verify: 8,
  accept: 9,
  discuss: 0,
  research: 2,
  reproduce: 2,
  tests: 7,
  docs: 7,
}

const dots = (done: number, live: number | null): ProgressDotState[] =>
  Array.from({ length: 10 }, (_, index) => {
    if (index < done) return "done"
    if (index === live) return "live"
    return "queued"
  })

const terminalDots = (intent: IntentSummary): ProgressDotState[] => {
  if (intent.stage === null) return dots(0, null)
  const table = intent.stage.status === "succeeded" ? PHASE_DONE : PHASE_BEFORE
  return dots(table[intent.stage.kind], null)
}

export const dotsFor = (intent: IntentSummary): ProgressDotState[] => {
  switch (intent.status) {
    case "accepted":
      return dots(10, null)
    case "awaiting_acceptance":
      return dots(9, 9)
    case "verifying":
      return dots(7, 7)
    case "building":
      return dots(3, 3)
    case "planned":
      return dots(3, null)
    case "critiqued":
      return dots(2, 2)
    case "specified":
      return dots(1, 1)
    case "clarifying":
    case "draft":
      return dots(0, 0)
    default:
      return terminalDots(intent)
  }
}

export const dotsLabel = (states: readonly ProgressDotState[], t: TFunction): string => {
  const done = states.filter((state) => state === "done").length
  const live = states.includes("live")
  const suffix = live ? t("intent.dots.liveSuffix") : ""
  return `${t("intent.dots.label", { done: live ? done + 1 : done })}${suffix}`
}

export const parseGroups = (value: unknown): IntentGroup[] => {
  if (typeof value !== "string") return []
  const tokens = value.split(",")
  return INTENT_GROUPS.filter((group) => tokens.includes(group))
}

export const groupsParam = (groups: readonly IntentGroup[]): string | undefined => {
  const present = INTENT_GROUPS.filter((group) => groups.includes(group))
  return present.length === 0 ? undefined : present.join(",")
}

export const canonicalSearch = (search: {
  q?: string
  status?: readonly IntentGroup[]
  project?: string
  stage?: StageKindValue
  author?: string
}): string => {
  const parts: string[] = []
  if (search.q !== undefined && search.q !== "") parts.push(`q=${encodeURIComponent(search.q)}`)
  const status = groupsParam(search.status ?? [])
  if (status !== undefined) parts.push(`status=${status}`)
  if (search.project !== undefined) parts.push(`project=${encodeURIComponent(search.project)}`)
  if (search.stage !== undefined) parts.push(`stage=${encodeURIComponent(search.stage)}`)
  if (search.author !== undefined) parts.push(`author=${encodeURIComponent(search.author)}`)
  return parts.join("&")
}

export const REVEAL_INITIAL = 8
export const REVEAL_STEP = 4

const revealCounts = new Map<string, number>()

export const readReveal = (key: string): number => revealCounts.get(key) ?? REVEAL_INITIAL

export const writeReveal = (key: string, count: number): void => {
  revealCounts.set(key, count)
}

export const resetReveal = (key: string): void => {
  revealCounts.delete(key)
}

export const shownGroups = (
  groups: IntentGroups,
  ordered: readonly IntentSummary[],
  count: number,
): IntentGroups => {
  const visible = new Set(ordered.slice(0, count).map((intent) => intent.id))
  const shown: IntentGroups = { active: [], queued: [], done: [] }
  for (const group of INTENT_GROUPS) {
    shown[group] = groups[group].filter((intent) => visible.has(intent.id))
  }
  return shown
}
