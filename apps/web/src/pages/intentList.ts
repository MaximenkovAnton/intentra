import type { IntentStatus, IntentSummary, StageKindValue } from "../api/types"
import type { ProgressDotState } from "../ui/primitives/ProgressDots"

export type IntentGroup = "active" | "queued" | "done"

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
