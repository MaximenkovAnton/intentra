import { Link } from "@tanstack/react-router"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { useApiErrorMessage } from "../api/errorMessages"
import { isNotFoundError } from "../api/errors"
import { useEvidence, useIntent, usePlan } from "../api/queries"
import { useIntentOverview, useWorkflows } from "../api/readModels"
import { IntentRow } from "../components/intent/IntentRow"
import { StatusBadge } from "../components/StatusBadge"
import { Button } from "../ui/primitives/Button"
import { EmptyState } from "../ui/primitives/EmptyState"
import { jobTone } from "../ui/status"
import { orderedTaskSteps, taskWorkflowOf, workflowTitleKey } from "./intentWorkflow"
import {
  intentDots,
  intentTimeInState,
  jobTimeInState,
  taskDots,
  taskState,
  taskTimeInState,
  verifyFailureReasons,
} from "./intentWorkspace"

export const IntentExecutionTab = ({ intentId }: { intentId: string }) => {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? "ru"
  const intent = useIntent(intentId)
  const plan = usePlan(intentId)
  const overview = useIntentOverview(intentId)
  const evidence = useEvidence(intentId)
  const workflows = useWorkflows()
  const apiErrorMessage = useApiErrorMessage()
  const [now] = useState(() => Date.now())
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set())

  const toggleTask = (taskId: string): void => {
    setCollapsed((current) => {
      const next = new Set(current)
      if (next.has(taskId)) next.delete(taskId)
      else next.add(taskId)
      return next
    })
  }

  const retry = (): void => {
    void plan.refetch()
    void evidence.refetch()
  }

  const errorState = (error: unknown) => (
    <section className="p-intent-tab-surface">
      <p className="field__error" role="alert">
        {apiErrorMessage(error)}
      </p>
      <Button variant="secondary" onClick={retry}>
        {t("intents.retry")}
      </Button>
    </section>
  )

  if (intent.isError) return errorState(intent.error)
  if (plan.isError && !isNotFoundError(plan.error)) return errorState(plan.error)
  if (evidence.isError) return errorState(evidence.error)

  if (
    intent.data === undefined ||
    intent.isPending ||
    plan.isPending ||
    evidence.isPending ||
    evidence.data === undefined
  ) {
    return (
      <section className="p-intent-tab-surface" aria-busy="true">
        <p role="status">{t("common.loading")}</p>
      </section>
    )
  }

  const detail = intent.data
  const tasks = plan.isError ? [] : (plan.data?.tasks ?? [])
  const jobs = evidence.data.jobs
  const verdicts = evidence.data.verdicts
  const stages = evidence.data.stages
  const gates = evidence.data.gates

  if (tasks.length === 0) {
    return (
      <section className="p-intent-tab-surface">
        <EmptyState
          title={t("intent.execution.emptyTitle")}
          description={t("intent.execution.emptyText")}
        />
      </section>
    )
  }

  const rootDots = intentDots({
    status: detail.intent.status,
    stages,
    gates,
    plan: plan.data,
    jobs,
    verdicts,
    taskWorkflow: (task) => taskWorkflowOf(task, workflows.data),
  })
  const rootDone = rootDots.filter((state) => state === "done").length
  const rootDotsLabel =
    t("intent.dots.label", { done: rootDone }) +
    (rootDots.includes("live") ? t("intent.dots.liveSuffix") : "")
  const rootTime = intentTimeInState(
    {
      status: detail.intent.status,
      createdAt: detail.intent.createdAt,
      acceptedAt: detail.intent.acceptedAt,
      activeJob: overview.data?.activeJob ?? null,
      stages,
    },
    now,
    locale,
  )

  return (
    <section className="p-intent-tab-surface">
      <p className="muted">{t("intent.execution.subtitle")}</p>
      <div className="p-intent-tree">
        <IntentRow
          depth={0}
          title={detail.intent.title}
          link={
            <Link
              className="p-intent-row__title"
              to="/intents/$id"
              params={{ id: intentId }}
            >
              {detail.intent.title}
            </Link>
          }
          states={rootDots}
          dotsLabel={rootDotsLabel}
          time={rootTime.text}
          timeTitle={t(rootTime.titleKey)}
          hasChildren={false}
        >
          {tasks.map((task) => {
            const workflow = taskWorkflowOf(task, workflows.data)
            const steps = orderedTaskSteps(task.id, jobs, workflow)
            const dots = taskDots(task, jobs, verdicts, workflow)
            const done = dots.filter((state) => state === "done").length
            const dotsLabel =
              t("intent.dots.label", { done }) +
              (dots.includes("live") ? t("intent.dots.liveSuffix") : "")
            const time = taskTimeInState(task, jobs, now, locale)
            const isCollapsed = collapsed.has(task.id)
            const workflowSlug = workflow?.id ?? task.workflow ?? "feature-delivery"
            const workflowTitle =
              workflow === null
                ? workflowSlug
                : t(workflowTitleKey(workflow.id), { defaultValue: workflow.title })
            const verifyReasonLines = verifyFailureReasons(task.id, jobs).map((problem) => {
              switch (problem.kind) {
                case "claim":
                  return t("intent.execution.verifyReasons.claim", {
                    statement: problem.statement,
                  })
                case "dodRow":
                  return t("intent.execution.verifyReasons.dodRow", { dodRowId: problem.dodRowId })
                case "gate":
                  return t("intent.execution.verifyReasons.gate", { criterion: problem.criterion })
              }
            })
            const hasDetails = steps.length > 0 || verifyReasonLines.length > 0
            return (
              <IntentRow
                key={task.id}
                depth={1}
                title={task.title}
                link={
                  <Link
                    className="p-intent-row__title"
                    to="/intents/$id/tasks/$taskId"
                    params={{ id: intentId, taskId: task.id }}
                  >
                    {task.title}
                  </Link>
                }
                states={dots}
                dotsLabel={dotsLabel}
                time={time.text}
                timeTitle={t(time.titleKey)}
                toggleLabel={isCollapsed ? t("intent.row.expand") : t("intent.row.collapse")}
                expanded={!isCollapsed}
                onToggle={() => toggleTask(task.id)}
                hasChildren={hasDetails}
                subtitle={
                  <span className="badge-row">
                    <span className="badge">
                      {t("intent.execution.workflowBadge", { workflow: workflowTitle })}
                    </span>
                    {taskState(task, jobs, verdicts, workflow) === "failed" ? (
                      <StatusBadge
                        label={t("intent.execution.stepStatuses.failed")}
                        tone={jobTone("failed")}
                      />
                    ) : null}
                  </span>
                }
              >
                {isCollapsed || !hasDetails ? undefined : (
                  <>
                    {verifyReasonLines.length === 0 ? null : (
                      <ul
                        className="list list--plain"
                        aria-label={t("intent.execution.verifyReasonsLabel")}
                      >
                        {verifyReasonLines.map((line, index) => (
                          <li key={`${line}-${String(index)}`}>{line}</li>
                        ))}
                      </ul>
                    )}
                    {steps.map((step) => {
                      const when = jobTimeInState(step.job, now, locale)
                      const label = t(`intent.workflowSteps.${step.kind}`, {
                        defaultValue: step.kind,
                      })
                      return (
                        <IntentRow
                          key={step.id}
                          depth={2}
                          title={label}
                          link={<span className="p-intent-row__title">{label}</span>}
                          subtitle={
                            <StatusBadge
                              label={t(`intent.execution.stepStatuses.${step.job.status}`)}
                              tone={jobTone(step.job.status)}
                            />
                          }
                          time={when.text}
                          timeTitle={t(when.titleKey)}
                          hasChildren={false}
                        />
                      )
                    })}
                  </>
                )}
              </IntentRow>
            )
          })}
        </IntentRow>
      </div>
      <p className="muted">{t("intent.execution.note")}</p>
    </section>
  )
}
