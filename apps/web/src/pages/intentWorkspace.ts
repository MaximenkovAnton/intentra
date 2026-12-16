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
  Workflow,
} from "../api/types"
import { readJobKind, readJobTaskId } from "../api/results"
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
  projectIds: readonly string[]
  projectKeys: readonly string[]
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

export type VerifyProblem =
  | { kind: "claim"; statement: string }
  | { kind: "dodRow"; dodRowId: string }
  | { kind: "gate"; criterion: string }

const TERMINAL_STATUSES = new Set<IntentStatus>([
  "accepted",
  "rejected",
  "cancelled",
  "dropped",
])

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
      projectIds: requirement.projectIds,
      projectKeys: requirement.projectKeys,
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
    projectIds: requirement.projectIds,
    projectKeys: requirement.projectKeys,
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
  projectId: string | null | undefined,
  workspaceKey?: string | null,
): ProjectAccess | null => {
  if (context === undefined) return null
  const project = context.projects.find((entry) => entry.id === projectId)
  if (project !== undefined) return project.role
  if (workspaceKey === undefined || workspaceKey === null) return null
  return context.workspaces.find((workspace) => workspace.key === workspaceKey)?.role ?? null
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

const failedJob = (job: Job | null): boolean =>
  job?.status === "failed" || job?.status === "expired" || job?.status === "cancelled"

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

const readText = (value: unknown): string | null =>
  typeof value === "string" && value.trim() !== "" ? value : null

const VERIFY_REPORT_ARRAYS = ["gates", "claims", "dodRows"] as const

const verifyReportOf = (result: Record<string, unknown> | null): Record<string, unknown> | null => {
  if (result === null) return null
  const report = isRecord(result.report) ? result.report : result
  return VERIFY_REPORT_ARRAYS.every((key) => Array.isArray(report[key])) ? report : null
}

const reportRecords = (
  report: Record<string, unknown>,
  key: (typeof VERIFY_REPORT_ARRAYS)[number],
): Record<string, unknown>[] => (report[key] as readonly unknown[]).filter(isRecord)

const verifyProblemsOf = (report: Record<string, unknown>): VerifyProblem[] => {
  const claims = reportRecords(report, "claims").flatMap((claim): VerifyProblem[] => {
    const statement = claim.status === "contradicted" ? readText(claim.statement) : null
    return statement === null ? [] : [{ kind: "claim", statement }]
  })
  const dodRows = reportRecords(report, "dodRows").flatMap((row): VerifyProblem[] => {
    const dodRowId = row.status === "fail" ? readText(row.dodRowId) : null
    return dodRowId === null ? [] : [{ kind: "dodRow", dodRowId }]
  })
  const gates = reportRecords(report, "gates").flatMap((gate): VerifyProblem[] => {
    const criterion = gate.status === "fail" ? readText(gate.criterion) : null
    return criterion === null ? [] : [{ kind: "gate", criterion }]
  })
  return [...claims, ...dodRows, ...gates]
}

export const verifyFailureReasons = (
  taskId: string,
  jobs: readonly Job[],
): readonly VerifyProblem[] => {
  const verify = latestJobOfKind(taskJobsOf(taskId, jobs), "verify")
  if (verify === null || !failedJob(verify)) return []
  const report = verifyReportOf(verify.result)
  return report === null ? [] : verifyProblemsOf(report)
}

export const jobGates = (job: Job): readonly GateStatus[] => {
  const report = verifyReportOf(job.result)
  if (report === null) return []
  return reportRecords(report, "gates").flatMap((raw): GateStatus[] => {
    const criterion = readText(raw.criterion)
    const status = raw.status
    if (criterion === null) return []
    if (status !== "pass" && status !== "fail" && status !== "skipped") return []
    const durationMs = typeof raw.durationMs === "number" ? raw.durationMs : 0
    return [
      {
        criterion,
        status,
        durationMs,
        ...(typeof raw.exitCode === "number" ? { exitCode: raw.exitCode } : {}),
        ...(typeof raw.outputSha256 === "string" ? { outputSha256: raw.outputSha256 } : {}),
        ...(typeof raw.projectId === "string" && raw.projectId !== ""
          ? { projectId: raw.projectId }
          : {}),
        ...(typeof raw.projectKey === "string" && raw.projectKey !== ""
          ? { projectKey: raw.projectKey }
          : {}),
      },
    ]
  })
}

export type GateGroup = {
  projectId: string
  projectKey: string | null
  gates: GateStatus[]
}

export type GroupedGates = {
  groups: GateGroup[]
  fallback: GateStatus[]
}

const gateSignature = (gate: GateStatus): string =>
  [gate.criterion, gate.status, gate.durationMs, gate.exitCode ?? "", gate.outputSha256 ?? ""].join(
    "|",
  )

export const groupedGates = (
  evidenceGates: readonly GateStatus[],
  jobs: readonly Job[],
  tasks: readonly PlanTask[],
  anchorProjectId: string | null,
): GroupedGates => {
  const groups = new Map<string, GateGroup>()
  const fallback: GateStatus[] = []
  const push = (gate: GateStatus, projectId: string | null, projectKey: string | null) => {
    if (projectId === null) {
      fallback.push(gate)
      return
    }
    const bucket = groups.get(projectId)
    if (bucket === undefined) {
      groups.set(projectId, { projectId, projectKey, gates: [gate] })
      return
    }
    bucket.gates.push(gate)
    if (bucket.projectKey === null && projectKey !== null) bucket.projectKey = projectKey
  }
  const projectOfJob = (
    job: Job,
  ): { projectId: string; projectKey: string | null } | null => {
    const payloadProjectId = job.payload.projectId
    if (typeof payloadProjectId === "string" && payloadProjectId !== "") {
      return { projectId: payloadProjectId, projectKey: null }
    }
    const taskId = readJobTaskId(job.payload)
    if (taskId === null) return null
    const task = tasks.find((entry) => entry.id === taskId)
    if (task === undefined) return null
    const projectId = task.projectId ?? anchorProjectId ?? null
    return projectId === null ? null : { projectId, projectKey: null }
  }
  // The API puts projectId/projectKey on every gate it can attribute. The job-derived project is
  // only a fallback for gates (or fixtures) without those fields.
  const jobProjectBySignature = new Map<string, { projectId: string; projectKey: string | null }>()
  const jobGatesWithProject: {
    gate: GateStatus
    projectId: string | null
    projectKey: string | null
  }[] = []
  for (const job of jobs) {
    const gates = jobGates(job)
    if (gates.length === 0) continue
    const project = projectOfJob(job)
    for (const gate of gates) {
      if (project !== null) jobProjectBySignature.set(gateSignature(gate), project)
      jobGatesWithProject.push({
        gate,
        projectId: project?.projectId ?? null,
        projectKey: project?.projectKey ?? null,
      })
    }
  }
  if (evidenceGates.length > 0) {
    const remaining = new Map<string, number>()
    for (const gate of evidenceGates) {
      const signature = gateSignature(gate)
      remaining.set(signature, (remaining.get(signature) ?? 0) + 1)
      const fallbackProject =
        gate.projectId === undefined ? jobProjectBySignature.get(signature) : undefined
      const projectId = gate.projectId ?? fallbackProject?.projectId ?? null
      const projectKey = gate.projectKey ?? fallbackProject?.projectKey ?? null
      push(gate, projectId, projectKey)
    }
    for (const entry of jobGatesWithProject) {
      const signature = gateSignature(entry.gate)
      const count = remaining.get(signature) ?? 0
      if (count > 0) {
        remaining.set(signature, count - 1)
        continue
      }
      push(entry.gate, entry.projectId, entry.projectKey)
    }
    return { groups: [...groups.values()], fallback }
  }
  for (const entry of jobGatesWithProject) {
    push(entry.gate, entry.projectId, entry.projectKey)
  }
  return { groups: [...groups.values()], fallback }
}

export const taskState = (
  task: PlanTask,
  jobs: readonly Job[],
  verdicts: readonly Verdict[],
  workflow: Workflow | null = null,
): TaskState => {
  const taskJobs = taskJobsOf(task.id, jobs)
  if (taskJobs.length === 0) return "queued"
  if (taskJobs.some((job) => job.status === "running" || job.status === "offered")) return "live"
  const workKinds = workflow === null ? ["build"] : workflow.stages.map((stage) => stage.kind)
  const work = taskJobs
    .filter((job) => workKinds.includes(readJobKind(job.payload) ?? ""))
    .reduce<Job | null>(
      (latest, job) => (latest === null || job.createdAt > latest.createdAt ? job : latest),
      null,
    )
  const review = latestJobOfKind(taskJobs, "review")
  if (failedJob(work)) return "failed"
  const verdict = latestTaskVerdict(task.id, jobs, verdicts)
  if (verdict?.decision === "changes" || verdict?.decision === "block") return "regressed"
  if (review?.status === "queued") return "live"
  if (failedJob(review)) return "failed"
  if (work?.status !== "succeeded") return "live"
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
  workflow: Workflow | null = null,
): readonly ProgressDotState[] => {
  const state = taskState(task, jobs, verdicts, workflow)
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

export type IntentDotsInput = {
  status: IntentStatus
  stages: readonly Stage[]
  gates: readonly GateStatus[]
  plan: Plan | undefined
  jobs: readonly Job[]
  verdicts: readonly Verdict[]
  taskWorkflow?: (task: PlanTask) => Workflow | null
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
    const stateOf = (task: PlanTask): TaskState =>
      taskState(task, input.jobs, input.verdicts, input.taskWorkflow?.(task) ?? null)
    const done = tasks.filter((task) => stateOf(task) === "done").length
    const filled = Math.min(4, Math.ceil((done / tasks.length) * 4))
    for (let index = 0; index < filled; index += 1) states[3 + index] = "done"
    if (tasks.some((task) => stateOf(task) === "live")) {
      const slot = states.findIndex(
        (state, index) => index >= 3 && index <= 6 && state === "queued",
      )
      if (slot !== -1) states[slot] = "live"
    }
    if (tasks.some((task) => stateOf(task) === "regressed")) {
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
