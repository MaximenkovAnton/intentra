import { Link, useNavigate, useParams, useSearch as useRouteSearch } from "@tanstack/react-router"
import { useEffect, useState } from "react"
import type { FormEvent, ReactNode } from "react"
import { useTranslation } from "react-i18next"
import type { ProjectRef } from "@intentra/contracts"
import { useApiErrorMessage } from "../api/errorMessages"
import { readDiffSummary, readJobLinks, readJobTaskId } from "../api/results"
import {
  useAcceptSpec,
  useCancelIntent,
  useDropIntent,
  useEvidence,
  useFindings,
  useIntent,
  usePauseIntent,
  usePlan,
  useResumeIntent,
  useResumeStage,
  useRetryIntent,
  useStartIntent,
  useUpdateIntentPriority,
} from "../api/queries"
import { useIntentOverview, useMeContext, useQueue, useWorkflows } from "../api/readModels"
import { canEdit, canManage } from "../auth/permissions"
import { AcceptIntentDialog } from "../components/intent/AcceptIntentDialog"
import { BatchQuestionCard } from "../components/intent/BatchQuestionCard"
import { DetailsSheet } from "../components/intent/DetailsSheet"
import type { DetailsAction } from "../components/intent/DetailsSheet"
import { FrontOfficePanel } from "../components/intent/FrontOfficePanel"
import { IntentComposer } from "../components/intent/IntentComposer"
import { IntentParticipants } from "../components/intent/IntentParticipants"
import { NowAside } from "../components/intent/NowAside"
import type { NowPanelLink } from "../components/intent/NowAside"
import { AcceptancePanel } from "../components/intent/panels/AcceptancePanel"
import { ChecksPanel } from "../components/intent/panels/ChecksPanel"
import { ExecutionPanel } from "../components/intent/panels/ExecutionPanel"
import { PlanPanel } from "../components/intent/panels/PlanPanel"
import { SpecPanel } from "../components/intent/panels/SpecPanel"
import { StatusBadge } from "../components/StatusBadge"
import { useMediaQuery } from "../hooks/useMediaQuery"
import { formatDateTime } from "../i18n/format"
import { pluralCategory } from "../i18n/plural"
import { useUnsavedWork } from "../pwa/unsavedWork"
import { AlertIcon } from "../ui/icons"
import { Avatar } from "../ui/primitives/Avatar"
import { Banner } from "../ui/primitives/Banner"
import { Button } from "../ui/primitives/Button"
import { Dialog } from "../ui/primitives/Dialog"
import { Textarea } from "../ui/primitives/Field"
import { Menu } from "../ui/primitives/Menu"
import { Panel } from "../ui/primitives/Panel"
import { PriorityChip } from "../ui/primitives/PriorityChip"
import { PriorityIcon } from "../ui/primitives/PriorityIcon"
import { ProgressDots } from "../ui/primitives/ProgressDots"
import { StageRail } from "../ui/primitives/StageRail"
import { Breadcrumbs } from "../ui/primitives/Breadcrumbs"
import { StatusDot } from "../ui/primitives/StatusDot"
import { intentTone, pausedTone, PRIORITY_LEVELS } from "../ui/status"
import type { IntentPanel, IntentPrimaryAction, IntentSearch } from "./intentScreen"
import {
  acceptanceProjectText,
  intentPrimaryAction,
  nowWhat,
  panelLabelKey,
  projectGroups,
  projectKeyOf,
} from "./intentScreen"
import { intentWorkflowOf, stageLabelKey, taskWorkflowOf, workflowRail } from "./intentWorkflow"
import {
  intentDots,
  intentTimeInState,
  nextRailKind,
  projectRole,
  taskState,
} from "./intentWorkspace"

const TERMINAL = new Set(["accepted", "rejected", "cancelled", "dropped"])

type PanelBodyProps = {
  intentId: string
  projects: readonly ProjectRef[]
  anchorProjectId: string | null
  taskId?: string
  onClearTask: () => void
  canManage: boolean
  onRequestAccept: () => void
}

const FilesAliasPanel = ({ focusFiles, ...rest }: PanelBodyProps & { focusFiles: boolean }) => (
  <ExecutionPanel {...rest} focusFiles={focusFiles} />
)

const PANEL_REGISTRY: Record<IntentPanel, (props: PanelBodyProps) => ReactNode> = {
  spec: (props) => (
    <SpecPanel
      intentId={props.intentId}
      projects={props.projects}
      anchorProjectId={props.anchorProjectId}
    />
  ),
  plan: (props) => (
    <PlanPanel
      intentId={props.intentId}
      projects={props.projects}
      anchorProjectId={props.anchorProjectId}
    />
  ),
  execution: (props) => (
    <ExecutionPanel
      intentId={props.intentId}
      projects={props.projects}
      anchorProjectId={props.anchorProjectId}
      taskId={props.taskId}
      onClearTask={props.onClearTask}
    />
  ),
  checks: (props) => (
    <ChecksPanel
      intentId={props.intentId}
      projects={props.projects}
      anchorProjectId={props.anchorProjectId}
    />
  ),
  files: (props) => <FilesAliasPanel {...props} focusFiles />,
  acceptance: (props) => (
    <AcceptancePanel
      intentId={props.intentId}
      projects={props.projects}
      anchorProjectId={props.anchorProjectId}
      canManage={props.canManage}
      onRequestAccept={props.onRequestAccept}
    />
  ),
}

const DropForm = ({ intentId, onClose }: { intentId: string; onClose: () => void }) => {
  const { t } = useTranslation()
  const drop = useDropIntent(intentId)
  const apiErrorMessage = useApiErrorMessage()
  const [reason, setReason] = useState("")
  const [error, setError] = useState<string | null>(null)
  useUnsavedWork(reason.trim() !== "")

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const trimmed = reason.trim()
    if (trimmed === "") {
      setError(t("intent.office.dropReasonRequired"))
      return
    }
    setError(null)
    drop.mutate(trimmed, { onSuccess: () => onClose() })
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title={t("intent.office.dropTitle")}
      closeLabel={t("common.close")}
    >
      <form className="p-intent-rework" onSubmit={submit} noValidate>
        <Textarea
          label={t("intent.office.dropReason")}
          value={reason}
          maxLength={2000}
          error={error ?? undefined}
          onChange={(event) => setReason(event.target.value)}
        />
        {drop.isError ? (
          <p className="field__error" role="alert">
            {apiErrorMessage(drop.error)}
          </p>
        ) : null}
        <div className="p-screen__actions">
          <Button type="submit" variant="danger" loading={drop.isPending}>
            {t("intent.office.dropSubmit")}
          </Button>
          <Button variant="ghost" onClick={onClose}>
            {t("common.cancel")}
          </Button>
        </div>
      </form>
    </Dialog>
  )
}

const CancelConfirm = ({ intentId, onClose }: { intentId: string; onClose: () => void }) => {
  const { t } = useTranslation()
  const cancel = useCancelIntent(intentId)
  const apiErrorMessage = useApiErrorMessage()

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title={t("intent.actions.cancelConfirm")}
      closeLabel={t("common.close")}
      footer={
        <Button
          variant="danger"
          loading={cancel.isPending}
          onClick={() => cancel.mutate(undefined, { onSuccess: onClose })}
        >
          {t("intent.actions.cancelConfirmSubmit")}
        </Button>
      }
    >
      {cancel.isError ? (
        <p className="field__error" role="alert">
          {apiErrorMessage(cancel.error)}
        </p>
      ) : null}
    </Dialog>
  )
}

const ReplyBanner = ({ count, onFocus }: { count: number; onFocus: () => void }) => {
  const { t } = useTranslation()
  return (
    <Banner
      severity="warning"
      action={
        <Button variant="secondary" size="sm" onClick={onFocus}>
          {t("intentScreen.banner.focus")}
        </Button>
      }
    >
      <span className="p-intent-banner__text">
        <AlertIcon />
        <span>{t(`intentScreen.banner.questions.${pluralCategory(count)}`, { count })}</span>
      </span>
    </Banner>
  )
}

export const IntentShellRoute = () => {
  const intentId = (useParams({ strict: false }) as { id?: string }).id
  return intentId === undefined ? null : <IntentShellPage intentId={intentId} />
}

export const IntentShellPage = ({ intentId }: { intentId: string }) => {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? "ru"
  const navigate = useNavigate()
  const search = useRouteSearch({ strict: false }) as IntentSearch
  const intent = useIntent(intentId)
  const overview = useIntentOverview(intentId)
  const plan = usePlan(intentId)
  const evidence = useEvidence(intentId)
  const findings = useFindings(intentId)
  const workflows = useWorkflows()
  const context = useMeContext()
  const queue = useQueue(intent.data?.intent.workspaceKey ?? null)
  const retry = useRetryIntent(intentId)
  const pause = usePauseIntent(intentId)
  const resume = useResumeIntent(intentId)
  const resumeStage = useResumeStage(intentId)
  const acceptSpec = useAcceptSpec(intentId)
  const start = useStartIntent(intentId)
  const updatePriority = useUpdateIntentPriority(intentId)
  const apiErrorMessage = useApiErrorMessage()
  const isWideLayout = useMediaQuery("(min-width: 1200px)")
  const [now, setNow] = useState(() => Date.now())
  const [isDetailsOpen, setIsDetailsOpen] = useState(false)
  const [isConfirmingAccept, setIsConfirmingAccept] = useState(false)
  const [isConfirmingCancel, setIsConfirmingCancel] = useState(false)
  const [isDropping, setIsDropping] = useState(false)
  const [answeredBatches, setAnsweredBatches] = useState<string[]>([])

  const activeStartedAt = overview.data?.activeJob?.startedAt ?? null
  useEffect(() => {
    if (activeStartedAt === null) return
    setNow(Date.now())
    const interval = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(interval)
  }, [activeStartedAt])

  const projectId = intent.data?.intent.projectId ?? null
  const role = projectRole(context.data, projectId, intent.data?.intent.workspaceKey)
  const edit = canEdit(role)
  const manage = canManage(role)
  const requestAccept = () => {
    if (findings.isError) return
    setIsConfirmingAccept(true)
  }

  const openPanel = (panel: IntentPanel) => {
    void navigate({
      to: "/intents/$id",
      params: { id: intentId },
      search: { ...search, panel },
    })
  }
  const closePanel = () => {
    void navigate({
      to: "/intents/$id",
      params: { id: intentId },
      search: search.q === undefined ? {} : { q: search.q },
      replace: true,
    })
  }
  const clearTask = () => {
    void navigate({
      to: "/intents/$id",
      params: { id: intentId },
      search: {
        ...(search.panel === undefined ? {} : { panel: search.panel }),
        ...(search.q === undefined ? {} : { q: search.q }),
      },
      replace: true,
    })
  }
  const actionError =
    [retry, pause, resume, start].find((action) => action.isError)?.error ?? null

  if (intent.isPending) {
    return (
      <div className="p-intent-loading" aria-busy="true">
        <p role="status">{t("common.loading")}</p>
      </div>
    )
  }
  if (intent.isError) {
    return (
      <section className="p-screen">
        <p className="field__error" role="alert">
          {t("intent.loadError")}
        </p>
        <Link className="p-button p-button--secondary p-button--md" to="/work">
          {t("notFound.back")}
        </Link>
      </section>
    )
  }

  const data = intent.data
  const terminal = TERMINAL.has(data.intent.status)
  const stages = evidence.data?.stages ?? []
  const latestStage = stages.at(-1)
  const hasActiveStage = stages.some(
    (stage) => stage.status === "pending" || stage.status === "running",
  )
  const failureReason =
    !terminal &&
    !hasActiveStage &&
    latestStage !== undefined &&
    (latestStage.status === "failed" || latestStage.status === "blocked")
      ? latestStage.error
      : null
  const blockedStage =
    !terminal && latestStage !== undefined && latestStage.status === "blocked"
      ? latestStage
      : null
  const dots = intentDots({
    status: data.intent.status,
    stages,
    gates: evidence.data?.gates ?? [],
    plan: plan.data,
    jobs: evidence.data?.jobs ?? [],
    verdicts: evidence.data?.verdicts ?? [],
    taskWorkflow: (task) => taskWorkflowOf(task, workflows.data),
  })
  const doneDots = dots.filter((state) => state === "done").length
  const dotsLabel =
    t("intent.dots.label", { done: doneDots }) +
    (dots.includes("live") ? t("intent.dots.liveSuffix") : "")
  const timeInState = intentTimeInState(
    {
      status: data.intent.status,
      createdAt: data.intent.createdAt,
      acceptedAt: data.intent.acceptedAt,
      activeJob: overview.data?.activeJob ?? null,
      stages,
    },
    now,
    locale,
  )
  const projects = data.intent.projects
  const workspaceKey = data.intent.workspaceKey
  const workspace = context.data?.workspaces.find((entry) => entry.key === workspaceKey)
  const anchorProjectId = data.intent.projectId
  const openBatches = new Map<string, typeof data.openEscalations>()
  for (const escalation of data.openEscalations) {
    const bucket = openBatches.get(escalation.batchId)
    if (bucket === undefined) openBatches.set(escalation.batchId, [escalation])
    else bucket.push(escalation)
  }
  for (const batchId of answeredBatches) {
    if (!openBatches.has(batchId)) openBatches.set(batchId, [])
  }
  const openQuestionCount = data.openEscalations.length
  const activeTask = (() => {
    const activeJobId = overview.data?.activeJob?.id
    if (activeJobId === undefined) return null
    const job = evidence.data?.jobs.find((entry) => entry.id === activeJobId)
    if (job === undefined) return null
    const taskId = readJobTaskId(job.payload)
    return plan.data?.tasks.find((task) => task.id === taskId) ?? null
  })()
  const workflow = intentWorkflowOf(data, workflows.data)
  const rail = workflow === null ? null : workflowRail(workflow, stages)
  const railItems =
    rail === null
      ? []
      : rail.steps.map((step) => ({
          kind: step.kind,
          label: t(stageLabelKey(step.kind), { defaultValue: step.title }),
          state: step.state,
        }))
  const railLabel = rail === null ? "" : (railItems[rail.position - 1]?.label ?? "")
  const activeStage = overview.data?.activeJob?.stage ?? null
  const nextKind = overview.data === undefined ? null : nextRailKind(overview.data)
  const awaitingAcceptance = data.intent.status === "awaiting_acceptance"
  const nextLabel = awaitingAcceptance
    ? t("intent.overview.nextAccept")
    : nextKind === null
      ? null
      : t(stageLabelKey(nextKind))
  const acceptance = evidence.data?.acceptance ?? null
  const changedFiles = (evidence.data?.jobs ?? []).reduce(
    (total, job) => total + (readDiffSummary(job.result)?.files ?? 0),
    0,
  )
  const activeJob = overview.data?.activeJob ?? null
  const activeStageJob = activeJob !== null && activeJob.stage !== null
  const canStart =
    edit &&
    !start.isSuccess &&
    (data.intent.status === "draft" || data.intent.status === "clarifying") &&
    stages.length === 0 &&
    projects.length > 0 &&
    !activeStageJob
  const statementAuthor =
    data.participants.find((participant) => participant.userId === data.intent.createdBy) ??
    data.participants[0] ??
    null
  const statementDate = formatDateTime(data.intent.createdAt, locale)
  const stageLabel =
    activeStage !== null
      ? t(stageLabelKey(activeStage), { defaultValue: activeStage })
      : activeJob !== null
        ? null
        : railLabel === ""
          ? null
          : railLabel
  const activeProjectName =
    (activeTask?.projectId === undefined
      ? null
      : (projects.find((project) => project.id === activeTask.projectId)?.name ?? null)) ??
    overview.data?.project?.name ??
    null
  const what = nowWhat({
    terminal,
    status: data.intent.status,
    paused: data.intent.pausedAt !== null,
    openQuestions: openQuestionCount,
    awaitingAcceptance,
    stageFailed: latestStage?.status === "failed",
    stageLabel,
    taskTitle: activeTask?.title ?? null,
    activeJob: overview.data?.activeJob != null,
    canStart,
  })
  const whatText = t(what.key, what.vars)
  const nowLinks: NowPanelLink[] = (["spec", "plan", "execution", "checks", "acceptance"] as const).map(
    (panel) => ({ panel, label: t(panelLabelKey(panel)), enabled: true }),
  )
  const activePanel: IntentPanel | undefined =
    search.panel ?? (search.task === undefined ? undefined : "execution")
  const panelBody = activePanel === undefined ? null : PANEL_REGISTRY[activePanel]
  const focusBatch = () => {
    const heading = document.getElementById("intent-batch-title")
    heading?.scrollIntoView({ block: "start" })
    heading?.focus()
  }
  const primaryKind = intentPrimaryAction({
    canAnswer: edit,
    canManage: manage && !findings.isError,
    canStart,
    terminal,
    paused: data.intent.pausedAt !== null,
    awaitingAcceptance,
    stageFailed: latestStage?.status === "failed",
    openQuestions: openQuestionCount,
  })
  const primaryLabel: Record<IntentPrimaryAction, string> = {
    answer: t("intentScreen.primary.answer"),
    accept: t("intentScreen.primary.accept"),
    start: t("intentScreen.primary.start"),
    pause: t("intentScreen.primary.pause"),
    resume: t("intentScreen.primary.resume"),
    retry: t("intentScreen.primary.retry"),
  }
  const primaryPending =
    primaryKind === "start"
      ? start.isPending
      : primaryKind === "pause"
        ? pause.isPending
        : primaryKind === "resume"
          ? resume.isPending
          : primaryKind === "retry"
            ? retry.isPending
            : false
  const runPrimary = () => {
    switch (primaryKind) {
      case "answer":
        focusBatch()
        return
      case "accept":
        requestAccept()
        return
      case "start":
        start.mutate()
        return
      case "pause":
        pause.mutate()
        return
      case "resume":
        resume.mutate()
        return
      case "retry":
        retry.mutate()
        return
      default:
        return
    }
  }
  const renderPrimary = () =>
    primaryKind === null ? null : (
      <Button variant="primary" loading={primaryPending} onClick={runPrimary}>
        {primaryLabel[primaryKind]}
      </Button>
    )
  const branch =
    (evidence.data?.jobs ?? [])
      .map((job) => readJobLinks(job.result).branch)
      .filter((value): value is string => value !== null)
      .at(-1) ?? null
  const gates = evidence.data?.gates ?? []
  const checksSummary =
    gates.length > 0
      ? { passed: gates.filter((gate) => gate.status === "pass").length, total: gates.length }
      : acceptance === null
        ? null
        : { passed: acceptance.met, total: acceptance.total }
  const detailsActions: DetailsAction[] = []
  if (edit && !terminal) {
    if (canStart && primaryKind !== "start") {
      detailsActions.push({
        id: "start",
        label: t("intent.office.start"),
        pending: start.isPending,
        onSelect: () => {
          setIsDetailsOpen(false)
          start.mutate()
        },
      })
    }
    if (data.intent.pausedAt === null && primaryKind !== "pause") {
      detailsActions.push({
        id: "pause",
        label: t("intent.actions.pause"),
        pending: pause.isPending,
        onSelect: () => {
          setIsDetailsOpen(false)
          pause.mutate()
        },
      })
    }
    if (data.intent.pausedAt !== null && primaryKind !== "resume") {
      detailsActions.push({
        id: "resume",
        label: t("intent.actions.resume"),
        pending: resume.isPending,
        onSelect: () => {
          setIsDetailsOpen(false)
          resume.mutate()
        },
      })
    }
    if (latestStage?.status === "failed" && primaryKind !== "retry") {
      detailsActions.push({
        id: "retry",
        label: t("intent.actions.retry"),
        pending: retry.isPending,
        onSelect: () => {
          setIsDetailsOpen(false)
          retry.mutate()
        },
      })
    }
    detailsActions.push({
      id: "cancel",
      label: t("intent.actions.cancel"),
      variant: "ghost",
      onSelect: () => {
        setIsDetailsOpen(false)
        setIsConfirmingCancel(true)
      },
    })
    detailsActions.push({
      id: "drop",
      label: t("intentScreen.drop"),
      variant: "ghost",
      onSelect: () => {
        setIsDetailsOpen(false)
        setIsDropping(true)
      },
    })
  }

  const timelineNode = (
    <div key="timeline" className="p-intent-timeline">
          <section
            className="p-intent-block p-intent-statement-card"
            aria-label={t("intent.statement.title")}
          >
            <p className="p-intent-statement__eyebrow">{t("intent.statement.title")}</p>
            <p className="p-intent-statement">{data.intent.statement}</p>
            <p className="p-intent-statement__meta">
              {statementAuthor === null ? null : (
                <>
                  <Avatar
                    name={statementAuthor.name}
                    src={statementAuthor.avatarUrl}
                    size="sm"
                    decorative
                  />
                  <span>{statementAuthor.name}</span>
                  <span aria-hidden="true" className="p-intent-statement__sep">
                    ·
                  </span>
                </>
              )}
              <span>{t("intent.statement.created", { date: statementDate })}</span>
            </p>
          </section>
          {[...openBatches].map(([batchId, questions]) => {
            if (questions.length === 0) {
              return (
                <section
                  key={batchId}
                  className="p-intent-block p-batch-card"
                  aria-labelledby={`intent-batch-answered-${batchId}`}
                >
                  <h2
                    id={`intent-batch-answered-${batchId}`}
                    className="p-intent-block__title"
                    tabIndex={-1}
                  >
                    {t("intentScreen.batch.title")}
                  </h2>
                  <p className="p-batch-card__sent" role="status">
                    {t("intentScreen.batch.sent")}
                  </p>
                  <p className="muted">{t("intentScreen.batch.sentHint")}</p>
                </section>
              )
            }
            return (
              <BatchQuestionCard
                key={batchId}
                intentId={intentId}
                questions={questions}
                canAnswer={edit}
                focusedQuestionId={search.q}
                onAnswered={(answeredBatchId) => {
                  setAnsweredBatches((current) => [...current, answeredBatchId])
                }}
              />
            )
          })}
          <FrontOfficePanel intentId={intentId} collapsed={data.intent.status !== "draft"} />
          <section className="p-intent-block" aria-labelledby="intent-plan-summary">
            <h2 id="intent-plan-summary" className="p-intent-block__title">
              {t("intentScreen.panels.plan")}
            </h2>
            {plan.data === undefined || plan.data.tasks.length === 0 ? (
              <p className="muted">{t("intent.execution.emptyText")}</p>
            ) : (
              projectGroups(plan.data.tasks, anchorProjectId).map((group) => (
                <div key={group.projectId} className="p-intent-group-summary">
                  <h3 className="p-intent-block__subtitle">
                    {projectKeyOf(projects, group.projectId)}
                  </h3>
                  <ul className="list">
                    {group.tasks.map((task) => {
                      const state = taskState(
                        task,
                        evidence.data?.jobs ?? [],
                        evidence.data?.verdicts ?? [],
                        taskWorkflowOf(task, workflows.data),
                      )
                      return (
                        <li key={task.id} className="list__item">
                          <Link
                            className="p-intent-block__link"
                            to="/intents/$id"
                            params={{ id: intentId }}
                            search={{ panel: "execution", task: task.id }}
                          >
                            {task.title}
                          </Link>
                          <StatusBadge
                            label={t(
                              `intentScreen.taskStates.${state === "regressed" ? "failed" : state}`,
                            )}
                            tone={
                              state === "done"
                                ? "success"
                                : state === "failed"
                                  ? "danger"
                                  : state === "live"
                                    ? "info"
                                    : "neutral"
                            }
                          />
                        </li>
                      )
                    })}
                  </ul>
                </div>
              ))
            )}
            <Button variant="secondary" size="sm" onClick={() => openPanel("plan")}>
              {t("intentScreen.openPanel", { panel: t(panelLabelKey("plan")) })}
            </Button>
          </section>
          <section className="p-intent-block" aria-labelledby="intent-progress-title">
            <h2 id="intent-progress-title" className="p-intent-block__title">
              {t("intent.stageProgress")}
            </h2>
            {rail === null ? (
              <p className="muted">{t("intent.overview.workflowPending")}</p>
            ) : (
              <StageRail
                items={railItems}
                valueText={t("intent.rail.valueText", {
                  position: rail.position,
                  total: rail.total,
                  label: railLabel,
                })}
                progressLabel={t("intent.stageProgress")}
                variant="compact"
              />
            )}
          </section>
          <section className="p-intent-block" aria-labelledby="intent-checks-summary">
            <h2 id="intent-checks-summary" className="p-intent-block__title">
              {t("intentScreen.panels.checks")}
            </h2>
            {acceptance === null || acceptance.projects.length === 0 ? (
              <p className="muted">{t("intentScreen.checks.empty")}</p>
            ) : (
              <ul className="list">
                {acceptance.projects.map((project) => {
                  const text = acceptanceProjectText(project)
                  return (
                    <li key={project.projectId} className="list__item">
                      {project.projectKey} · {t(text.key, text.vars)}
                    </li>
                  )
                })}
              </ul>
            )}
            <Button variant="secondary" size="sm" onClick={() => openPanel("checks")}>
              {t("intentScreen.openPanel", { panel: t(panelLabelKey("checks")) })}
            </Button>
          </section>
          <section className="p-intent-block" aria-labelledby="intent-acceptance-summary">
            <h2 id="intent-acceptance-summary" className="p-intent-block__title">
              {t("intentScreen.panels.acceptance")}
            </h2>
            {acceptance === null ? (
              <p className="muted">{t("intent.acceptance.empty")}</p>
            ) : (
              <p>
                {t("intent.acceptance.metOfTotal", {
                  met: acceptance.met,
                  total: acceptance.total,
                })}
                {changedFiles === 0
                  ? null
                  : ` · ${t("intentScreen.acceptance.changedFiles", { count: changedFiles })}`}
              </p>
            )}
            <Link
              className="p-button p-button--secondary p-button--sm"
              to="/intents/$id"
              params={{ id: intentId }}
              search={{ panel: "acceptance" }}
            >
              {t("intentScreen.openAcceptance")}
            </Link>
          </section>
    </div>
  )
  const asideNode = (
        <NowAside
          key="aside"
          stageLabel={stageLabel}
          projectName={activeProjectName}
          taskTitle={activeTask?.title ?? null}
          what={whatText}
          nextLabel={nextLabel}
          time={timeInState}
          queue={queue.data}
          intentId={intentId}
          links={nowLinks}
          primary={renderPrimary()}
        />
  )

  return (
    <section className="p-intent-shell">
      <header className="p-intent-header">
        <div className="p-intent-header__title">
          <Breadcrumbs
            label={t("intent.breadcrumbs.label")}
            items={[
              {
                label: workspace?.name ?? workspaceKey,
                href: `/work?workspace=${workspaceKey}`,
              },
              { label: data.intent.title },
            ]}
          />
          <h1 id="intent-title" tabIndex={-1}>
            {data.intent.title}
          </h1>
          <div className="p-intent-header__meta">
            <span className="badge-row">
              <StatusDot tone={intentTone(data.intent.status)} />
              <span>{t(`intents.statuses.${data.intent.status}`)}</span>
            </span>
            {data.intent.pausedAt === null ? null : (
              <span className="badge-row">
                <StatusDot tone={pausedTone(data.intent.pausedAt)} />
                <span>{t("intent.actions.paused")}</span>
              </span>
            )}
            <time title={t(timeInState.titleKey)}>{timeInState.text}</time>
            <ProgressDots
              states={dots}
              label={dotsLabel}
              legend={t("intent.dots.legend")}
              legendRegress={t("intent.dots.legendRegress")}
              legendTrigger={t("intent.dots.legendTrigger")}
              closeLabel={t("common.close")}
            />
            {projects.length === 0 ? (
              <span className="p-project-chip p-project-chip--static">
                {t("intentScreen.scope.all")}
              </span>
            ) : (
              <span className="p-intent-header__scope">
                {projects.map((project) => (
                  <span key={project.id} className="p-project-chip p-project-chip--static">
                    {project.key}
                  </span>
                ))}
              </span>
            )}
            {edit ? (
              <PriorityChip
                level={data.intent.priority}
                label={t(`intents.priority.${data.intent.priority}`)}
                menuLabel={t("priority.menuLabel", {
                  label: t(`intents.priority.${data.intent.priority}`),
                })}
                options={PRIORITY_LEVELS.map((level) => ({
                  level,
                  label: t(`intents.priority.${level}`),
                  consequence: t(`priority.consequences.${level}`),
                }))}
                onChange={(level) => {
                  updatePriority.mutate(level)
                }}
                sheetTitle={t("priority.menuTitle")}
                sheetCloseLabel={t("common.close")}
              />
            ) : (
              <span
                className="p-priority-readonly"
                aria-label={t("priority.chipLabel", {
                  label: t(`intents.priority.${data.intent.priority}`),
                })}
              >
                <PriorityIcon level={data.intent.priority} />
                <span>{t(`intents.priority.${data.intent.priority}`)}</span>
              </span>
            )}
            <IntentParticipants participants={data.participants} meId={context.data?.user.id} />
          </div>
        </div>
        <div className="p-screen__actions">
          {renderPrimary()}
          <Button variant="secondary" onClick={() => setIsDetailsOpen(true)}>
            {t("intentScreen.details.open")}
          </Button>
          {canStart && primaryKind !== "start" ? (
            <Button variant="secondary" loading={start.isPending} onClick={() => start.mutate()}>
              {t("intent.office.start")}
            </Button>
          ) : null}
          {edit && !terminal && data.intent.pausedAt === null && primaryKind !== "pause" ? (
            <Button variant="secondary" loading={pause.isPending} onClick={() => pause.mutate()}>
              {t("intent.actions.pause")}
            </Button>
          ) : null}
          {edit && !terminal && data.intent.pausedAt !== null && primaryKind !== "resume" ? (
            <Button variant="secondary" loading={resume.isPending} onClick={() => resume.mutate()}>
              {t("intent.actions.resume")}
            </Button>
          ) : null}
          {edit && !terminal && latestStage?.status === "failed" && primaryKind !== "retry" ? (
            <Button variant="secondary" loading={retry.isPending} onClick={() => retry.mutate()}>
              {t("intent.actions.retry")}
            </Button>
          ) : null}
          {edit && !terminal ? (
            <Menu
              label={t("intentScreen.more")}
              items={[
                {
                  id: "cancel",
                  label: t("intent.actions.cancel"),
                  onSelect: () => setIsConfirmingCancel(true),
                },
                {
                  id: "drop",
                  label: t("intentScreen.drop"),
                  onSelect: () => setIsDropping(true),
                },
              ]}
            />
          ) : null}
        </div>
      </header>
      {updatePriority.isError ? (
        <p className="field__error" role="alert">
          {apiErrorMessage(updatePriority.error)}
        </p>
      ) : null}
      {failureReason === null ? null : (
        <div className="p-intent-failure" role="alert">
          <h2>{t("intent.failure.title")}</h2>
          <p className="field__error">{failureReason}</p>
          {blockedStage !== null && edit ? (
            <>
              <p className="p-intent-failure__hint">{t("intent.actions.resumeHint")}</p>
              <div className="p-screen__actions">
                <Button
                  variant="primary"
                  loading={resumeStage.isPending}
                  onClick={() => resumeStage.mutate()}
                >
                  {t("intent.actions.resumeStage")}
                </Button>
                {blockedStage.kind === "spec_critic" ? (
                  <Button
                    variant="secondary"
                    loading={acceptSpec.isPending}
                    onClick={() => acceptSpec.mutate()}
                  >
                    {t("intent.actions.acceptSpec")}
                  </Button>
                ) : null}
              </div>
              {resumeStage.isError ? (
                <p className="field__error" role="alert">
                  {apiErrorMessage(resumeStage.error)}
                </p>
              ) : null}
              {acceptSpec.isError ? (
                <p className="field__error" role="alert">
                  {apiErrorMessage(acceptSpec.error)}
                </p>
              ) : null}
            </>
          ) : null}
        </div>
      )}
      {actionError === null ? null : (
        <p className="field__error" role="alert">
          {apiErrorMessage(actionError)}
        </p>
      )}
      {awaitingAcceptance && manage && findings.isError ? (
        <p className="field__error" role="alert">
          {apiErrorMessage(findings.error)}
        </p>
      ) : null}
      {openQuestionCount === 0 ? null : (
        <ReplyBanner count={openQuestionCount} onFocus={focusBatch} />
      )}
      <div className="p-intent-layout">
        {isWideLayout ? timelineNode : asideNode}
        {isWideLayout ? asideNode : timelineNode}
        <div key="composer" className="p-intent-composer-slot">
          <IntentComposer intentId={intentId} canWrite={edit} />
        </div>
      </div>
      <div className="p-sticky-action p-intent-sticky">
        {renderPrimary()}
        <Button variant="secondary" onClick={() => setIsDetailsOpen(true)}>
          {t("intentScreen.details.open")}
        </Button>
      </div>
      <DetailsSheet
        open={isDetailsOpen}
        onOpenChange={setIsDetailsOpen}
        intentId={intentId}
        canEdit={edit}
        projects={projects}
        onPanel={openPanel}
        actions={detailsActions}
      />
      {panelBody === null || activePanel === undefined ? null : (
        <Panel
          open
          onOpenChange={(open) => {
            if (!open) closePanel()
          }}
          title={t(panelLabelKey(activePanel))}
          closeLabel={t("common.close")}
        >
          {panelBody({
            intentId,
            projects,
            anchorProjectId,
            ...(search.task === undefined ? {} : { taskId: search.task }),
            onClearTask: clearTask,
            canManage: manage,
            onRequestAccept: requestAccept,
          })}
        </Panel>
      )}
      {isConfirmingAccept ? (
        <AcceptIntentDialog
          intentId={intentId}
          intentTitle={data.intent.title}
          branch={branch}
          changedFiles={changedFiles}
          checks={checksSummary}
          onClose={() => setIsConfirmingAccept(false)}
        />
      ) : null}
      {isConfirmingCancel ? (
        <CancelConfirm intentId={intentId} onClose={() => setIsConfirmingCancel(false)} />
      ) : null}
      {isDropping ? <DropForm intentId={intentId} onClose={() => setIsDropping(false)} /> : null}
    </section>
  )
}
