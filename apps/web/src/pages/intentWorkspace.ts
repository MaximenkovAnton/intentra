import type {
  Acceptance,
  Evidence,
  IntentOverview,
  MeContext,
  SpecBundle,
  SpecVersion,
} from "../api/types"
import type { ProjectAccess } from "../auth/permissions"
import type { StageKind } from "../ui/primitives/StageRail"
import type { AcceptanceStatus } from "../ui/status"

export type AcceptanceSource = "verified" | "spec" | "none"

export type AcceptanceRowStatus = AcceptanceStatus

export type AcceptanceRow = {
  acId: string
  requirementId: string
  text: string
  status: AcceptanceRowStatus
}

export type AcceptanceView = {
  source: AcceptanceSource
  met: number
  total: number
  rows: AcceptanceRow[]
}

const TAB_BY_KIND: Record<StageKind, string> = {
  intake: "spec",
  spec: "spec",
  spec_critic: "critic",
  plan: "plan",
  build: "build",
  review: "build",
  verify: "build",
  accept: "evidence",
}

export const currentRailKind = (overview: IntentOverview): StageKind => {
  if (overview.activeJob !== null && overview.activeJob.stage !== null) {
    return overview.activeJob.stage
  }
  const started = overview.stages.filter((stage) => stage.startedAt !== null)
  const last = started[started.length - 1]
  return last === undefined ? "intake" : last.kind
}

export const stageTabPath = (kind: StageKind): string => TAB_BY_KIND[kind]

export const nextRailKind = (overview: IntentOverview): StageKind | null =>
  overview.next?.kind ?? null

export const formatElapsedClock = (milliseconds: number): string => {
  const totalSeconds = Math.max(0, Math.floor(milliseconds / 1000))
  const seconds = totalSeconds % 60
  const minutes = Math.floor(totalSeconds / 60) % 60
  const hours = Math.floor(totalSeconds / 3600)
  const pad = (value: number) => String(value).padStart(2, "0")
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${pad(minutes)}:${pad(seconds)}`
}

const requirementStatus = (
  requirement: Acceptance["requirements"][number],
  rows: readonly Acceptance["dodRows"][number][],
): AcceptanceRowStatus => {
  if (rows.some((row) => row.status === "fail")) return "failed"
  if (requirement.status === "waived") return "waived"
  if (rows.length > 0 && rows.every((row) => row.status === "pass")) return "passed"
  return "pending"
}

const verifiedRows = (acceptance: Acceptance): AcceptanceRow[] =>
  acceptance.requirements.map((requirement) => ({
    acId: requirement.acId,
    requirementId: requirement.id,
    text: requirement.text,
    status: requirementStatus(
      requirement,
      acceptance.dodRows.filter((row) => row.requirementId === requirement.id),
    ),
  }))

const specRows = (bundle: SpecBundle): AcceptanceRow[] =>
  bundle.requirements.map((requirement) => ({
    acId: requirement.acId,
    requirementId: requirement.id,
    text: requirement.text,
    status: "not-verified",
  }))

export const acceptanceView = (
  evidence: Evidence | undefined,
  bundle: SpecBundle | undefined,
): AcceptanceView => {
  const acceptance = evidence?.acceptance ?? null
  if (acceptance !== null) {
    return {
      source: "verified",
      met: acceptance.met,
      total: acceptance.total,
      rows: verifiedRows(acceptance),
    }
  }
  if (bundle !== undefined) {
    return {
      source: "spec",
      met: 0,
      total: bundle.requirements.length,
      rows: specRows(bundle),
    }
  }
  return { source: "none", met: 0, total: 0, rows: [] }
}

export const selectedSpecVersion = (
  versions: readonly SpecVersion[],
  selected: number | null,
): SpecVersion | null => {
  const match = versions.find((version) => version.version === selected)
  if (match !== undefined) return match
  return versions.reduce<SpecVersion | null>(
    (current, version) => (current === null || version.version > current.version ? version : current),
    null,
  )
}

export const projectRole = (
  context: MeContext | undefined,
  projectId: string | undefined,
): ProjectAccess | null => {
  if (context === undefined) return null
  if (context.user.isAdmin) return "admin"
  if (projectId === undefined) return null
  return context.projects.find((project) => project.id === projectId)?.role ?? null
}
