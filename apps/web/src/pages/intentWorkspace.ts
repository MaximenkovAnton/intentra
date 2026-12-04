import type {
  Acceptance,
  Evidence,
  GateStatus,
  IntentOverview,
  IntentStatus,
  Job,
  MeContext,
  Plan,
  PlanTask,
  SpecBundle,
  Stage,
  StageKindValue,
  Verdict,
} from "../api/types"
import { readDiffSummary, readJobKind, readJobTaskId } from "../api/results"
import type { DiffSummary } from "../api/results"
import type { ProjectAccess } from "../auth/permissions"
import { formatElapsedClock, formatRelativeTime } from "../i18n/time"
import type { ProgressDotState } from "../ui/primitives/ProgressDots"
import type { AcceptanceStatus } from "../ui/status"

export type AcceptanceSource = "verified" | "spec" | "none"

export type AcceptanceRowStatus = AcceptanceStatus

export type AcceptanceRow = {
  acId: string
  requirementId: string
  text: string
  status: AcceptanceRowStatus
  testRef: string | null
  probe: string | null
}

export type AcceptanceView = {
  source: AcceptanceSource
  met: number
  total: number
  rows: AcceptanceRow[]
}

export type TimeInState = {
  text: string
  titleKey: string
}

export type TaskState = "queued" | "live" | "failed" | "regressed" | "done"

export type TaskStep = {
  id: string
  kind: string
  job: Job
  diff: DiffSummary | null
}

const TERMINAL_STATUSES = new Set<IntentStatus>(["accepted", "rejected", "cancelled"])

const lastStartedStage = (stages: readonly Stage[]): Stage | undefined => {
  const started = stages.filter((stage) => stage.startedAt !== null)
  return started[started.length - 1]
}

export const nextRailKind = (overview: IntentOverview): StageKindValue | null =>
  overview.next?.kind ?? null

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
  acceptance.requirements.map((requirement) => {
    const dod = acceptance.dodRows.find((row) => row.requirementId === requirement.id)
    return {
      acId: requirement.acId,
      requirementId: requirement.id,
      text: requirement.text,
      status: requirementStatus(
        requirement,
        acceptance.dodRows.filter((row) => row.requirementId === requirement.id),
      ),
      testRef: dod?.testRef ?? null,
      probe: dod?.probe ?? null,
    }
  })

const specRows = (bundle: SpecBundle): AcceptanceRow[] =>
  bundle.requirements.map((requirement) => ({
    acId: requirement.acId,
    requirementId: requirement.id,
    text: requirement.text,
    status: "not-verified",
    testRef: null,
    probe: null,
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

export const projectRole = (
  context: MeContext | undefined,
  projectId: string | undefined,
): ProjectAccess | null => {
  if (context === undefined) return null
  if (projectId === undefined) return null
  return context.projects.find((project) => project.id === projectId)?.role ?? null
}

export type IntentTimeInput = {
  status: IntentStatus
  createdAt: string
  acceptedAt: string | null
  activeJob: { startedAt: string | null } | null
  stages: readonly Stage[]
}

export const intentTimeInState = (
  input: IntentTimeInput,
  now: number,
  locale: string,
): TimeInState => {
  if (TERMINAL_STATUSES.has(input.status)) {
    return {
      text: formatRelativeTime(input.acceptedAt ?? input.createdAt, new Date(now), locale),
      titleKey: "intent.time.finished",
    }
  }
  if (input.activeJob !== null) {
    const startedAt =
      input.activeJob.startedAt ?? lastStartedStage(input.stages)?.startedAt ?? input.createdAt
    return {
      text: formatElapsedClock(now - Date.parse(startedAt)),
      titleKey: "intent.time.inState",
    }
  }
  return {
    text: formatRelativeTime(input.createdAt, new Date(now), locale),
    titleKey: "intent.time.queued",
  }
}

const taskJobsOf = (taskId: string, jobs: readonly Job[]): Job[] =>
  jobs.filter((job) => readJobTaskId(job.payload) === taskId)

const latestTaskVerdict = (
  taskId: string,
  jobs: readonly Job[],
  verdicts: readonly Verdict[],
): Verdict | null => {
  const reviewIds = new Set(
    taskJobsOf(taskId, jobs)
      .filter((job) => readJobKind(job.payload) === "review")
      .map((job) => job.id),
  )
  return verdicts
    .filter((verdict) => reviewIds.has(verdict.jobId))
    .reduce<Verdict | null>(
      (current, verdict) => (current === null || verdict.round > current.round ? verdict : current),
      null,
    )
}

const latestJobOfKind = (taskJobs: readonly Job[], kind: string): Job | null =>
  taskJobs
    .filter((job) => readJobKind(job.payload) === kind)
    .reduce<Job | null>(
      (latest, job) => (latest === null || job.createdAt > latest.createdAt ? job : latest),
      null,
    )

export const jobTimeInState = (job: Job, now: number, locale: string): TimeInState => {
  const at = job.finishedAt ?? job.startedAt ?? job.createdAt
  const text = formatRelativeTime(at, new Date(now), locale)
  if (job.finishedAt !== null) return { text, titleKey: "intent.time.finished" }
  if (job.startedAt !== null) return { text, titleKey: "intent.time.inState" }
  return { text, titleKey: "intent.time.queued" }
}

export const taskState = (
  task: PlanTask,
  jobs: readonly Job[],
  verdicts: readonly Verdict[],
): TaskState => {
  const taskJobs = taskJobsOf(task.id, jobs)
  if (taskJobs.length === 0) return "queued"
  if (taskJobs.some((job) => job.status === "running" || job.status === "offered")) return "live"
  const build = latestJobOfKind(taskJobs, "build")
  const review = latestJobOfKind(taskJobs, "review")
  if (
    build?.status === "failed" ||
    build?.status === "expired" ||
    build?.status === "cancelled"
  ) {
    return "failed"
  }
  const verdict = latestTaskVerdict(task.id, jobs, verdicts)
  if (verdict?.decision === "changes" || verdict?.decision === "block") return "regressed"
  if (review?.status === "queued") return "live"
  if (
    review?.status === "failed" ||
    review?.status === "expired" ||
    review?.status === "cancelled"
  ) {
    return "failed"
  }
  if (build?.status !== "succeeded") return "live"
  if (review !== null && review.status !== "succeeded") return "live"
  return "done"
}

export const taskTimeInState = (
  task: PlanTask,
  jobs: readonly Job[],
  now: number,
  locale: string,
): TimeInState => {
  const taskJobs = taskJobsOf(task.id, jobs)
  const build = latestJobOfKind(
    taskJobs.filter((job) => job.status === "succeeded"),
    "build",
  )
  if (build?.finishedAt != null) {
    return {
      text: formatRelativeTime(build.finishedAt, new Date(now), locale),
      titleKey: "intent.time.finished",
    }
  }
  const active = taskJobs.find((job) => job.status === "running" || job.status === "offered")
  if (active?.startedAt != null) {
    return {
      text: formatElapsedClock(now - Date.parse(active.startedAt)),
      titleKey: "intent.time.inState",
    }
  }
  if (taskJobs.length === 0) return { text: "—", titleKey: "intent.time.queued" }
  const earliest = taskJobs.reduce((current, job) =>
    job.createdAt < current.createdAt ? job : current,
  )
  return {
    text: formatRelativeTime(earliest.createdAt, new Date(now), locale),
    titleKey: "intent.time.queued",
  }
}

export const taskDots = (
  task: PlanTask,
  jobs: readonly Job[],
  verdicts: readonly Verdict[],
): readonly ProgressDotState[] => {
  const state = taskState(task, jobs, verdicts)
  if (state === "done") return Array<ProgressDotState>(10).fill("done")
  const steps = taskJobsOf(task.id, jobs)
  if (steps.length === 0) return Array<ProgressDotState>(10).fill("queued")
  const succeeded = steps.filter((job) => job.status === "succeeded").length
  const filled = Math.min(10, Math.ceil((succeeded / steps.length) * 10))
  const states = Array<ProgressDotState>(10).fill("queued")
  for (let index = 0; index < filled; index += 1) states[index] = "done"
  if (filled < 10 && state === "regressed") states[filled] = "regressed"
  else if (filled < 10 && state === "live") states[filled] = "live"
  return states
}

export const workflowOf = (task: PlanTask): string =>
  task.workflow ?? task.stack ?? task.reviewLens

export const taskSteps = (taskId: string, jobs: readonly Job[]): TaskStep[] => {
  const rank = (job: Job): number => {
    const kind = readJobKind(job.payload)
    return kind === "build" ? 0 : kind === "review" ? 1 : 2
  }
  return taskJobsOf(taskId, jobs)
    .sort((left, right) => rank(left) - rank(right) || left.createdAt.localeCompare(right.createdAt))
    .map((job) => ({
      id: job.id,
      kind: readJobKind(job.payload) ?? "",
      job,
      diff: readDiffSummary(job.result),
    }))
}

export type IntentDotsInput = {
  status: IntentStatus
  stages: readonly Stage[]
  gates: readonly GateStatus[]
  plan: Plan | undefined
  jobs: readonly Job[]
  verdicts: readonly Verdict[]
}

const stageStatus = (stages: readonly Stage[], kind: Stage["kind"]): Stage["status"] | null =>
  stages.find((stage) => stage.kind === kind)?.status ?? null

const isDone = (status: Stage["status"] | null): boolean => status === "succeeded"

const isLive = (status: Stage["status"] | null): boolean =>
  status === "running" || status === "pending"

const SLOT_BY_STAGE: Record<StageKindValue, number> = {
  intake: 0,
  spec: 1,
  spec_critic: 1,
  plan: 2,
  build: 6,
  review: 6,
  verify: 7,
  accept: 9,
  discuss: 0,
  research: 1,
  reproduce: 1,
  tests: 7,
  docs: 7,
}

export const intentDots = (input: IntentDotsInput): readonly ProgressDotState[] => {
  if (input.status === "accepted") return Array<ProgressDotState>(10).fill("done")
  const states = Array<ProgressDotState>(10).fill("queued")
  const intake = stageStatus(input.stages, "intake")
  const spec = stageStatus(input.stages, "spec")
  const critic = stageStatus(input.stages, "spec_critic")
  const plan = stageStatus(input.stages, "plan")
  const verify = stageStatus(input.stages, "verify")

  if (isDone(intake)) states[0] = "done"
  else if (isLive(intake)) states[0] = "live"

  if (isDone(spec) && isDone(critic)) states[1] = "done"
  else if (isLive(spec) || isLive(critic)) states[1] = "live"

  if (isDone(plan) || input.plan !== undefined) states[2] = "done"
  else if (isLive(plan)) states[2] = "live"

  const tasks = input.plan?.tasks ?? []
  if ((isDone(plan) || input.plan !== undefined) && tasks.length > 0) {
    const done = tasks.filter((task) => taskState(task, input.jobs, input.verdicts) === "done").length
    const filled = Math.min(4, Math.ceil((done / tasks.length) * 4))
    for (let index = 0; index < filled; index += 1) states[3 + index] = "done"
    if (tasks.some((task) => taskState(task, input.jobs, input.verdicts) === "live")) {
      const slot = states.findIndex(
        (state, index) => index >= 3 && index <= 6 && state === "queued",
      )
      if (slot !== -1) states[slot] = "live"
    }
    if (tasks.some((task) => taskState(task, input.jobs, input.verdicts) === "regressed")) {
      const live = states.findIndex(
        (state, index) => index >= 3 && index <= 6 && state === "live",
      )
      const queued = states.findIndex(
        (state, index) => index >= 3 && index <= 6 && state === "queued",
      )
      const slot = live !== -1 ? live : queued
      if (slot !== -1) states[slot] = "regressed"
    }
  }

  if (isDone(verify)) states[7] = "done"
  else if (isLive(verify)) states[7] = "live"

  if (input.gates.some((gate) => gate.criterion === "tests" && gate.status === "pass")) {
    states[8] = "done"
  }

  if (input.status === "awaiting_acceptance") states[9] = "live"

  const activeKind = input.stages.find((stage) => stage.status === "running")?.kind
  if (activeKind !== undefined) {
    const slot = SLOT_BY_STAGE[activeKind]
    if (slot >= 3 && slot <= 6) {
      const taskSlots = states.slice(3, 7)
      const queued = states.findIndex(
        (state, index) => index >= 3 && index <= 6 && state === "queued",
      )
      if (
        queued !== -1 &&
        !taskSlots.includes("live") &&
        !taskSlots.every((state) => state === "done")
      ) {
        states[queued] = "live"
      }
    } else if (states[slot] === "queued") {
      states[slot] = "live"
    }
  }
  return states
}
