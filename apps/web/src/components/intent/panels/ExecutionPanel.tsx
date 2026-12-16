import { Link } from "@tanstack/react-router"
import { useEffect, useRef } from "react"
import { useTranslation } from "react-i18next"
import type { ProjectRef } from "@intentra/contracts"
import { useApiErrorMessage } from "../../../api/errorMessages"
import { useEvidence, usePlan } from "../../../api/queries"
import { useIntentOverview, useWorkflows } from "../../../api/readModels"
import { readDiffSummary, readJobTaskId } from "../../../api/results"
import { StatusBadge } from "../../StatusBadge"
import { EmptyState } from "../../../ui/primitives/EmptyState"
import { jobTone } from "../../../ui/status"
import { acceptanceProjectText, projectKeyOf } from "../../../pages/intentScreen"
import { jobTimeInState, taskState } from "../../../pages/intentWorkspace"
import { orderedTaskSteps, taskWorkflowOf, workflowTitleKey } from "../../../pages/intentWorkflow"
import { TaskView } from "../TaskView"

export type ExecutionPanelProps = {
  intentId: string
  projects: readonly ProjectRef[]
  anchorProjectId: string | null
  taskId?: string
  focusFiles?: boolean
  onClearTask: () => void
}

export const ExecutionPanel = ({
  intentId,
  projects,
  anchorProjectId,
  taskId,
  focusFiles,
  onClearTask,
}: ExecutionPanelProps) => {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? "ru"
  const intent = usePlan(intentId)
  const evidence = useEvidence(intentId)
  const overview = useIntentOverview(intentId)
  const workflows = useWorkflows()
  const apiErrorMessage = useApiErrorMessage()
  const filesRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!focusFiles) return
    filesRef.current?.scrollIntoView({ block: "start" })
  }, [focusFiles])

  if (taskId !== undefined) {
    return (
      <div className="p-intent-panel">
        <TaskView intentId={intentId} taskId={taskId} onBack={onClearTask} />
      </div>
    )
  }

  if (intent.isPending || evidence.isPending) {
    return (
      <div className="p-intent-panel" aria-busy="true">
        <p role="status">{t("common.loading")}</p>
      </div>
    )
  }
  if (intent.isError || evidence.isError) {
    return (
      <div className="p-intent-panel">
        <p className="field__error" role="alert">
          {apiErrorMessage(intent.isError ? intent.error : evidence.error)}
        </p>
      </div>
    )
  }

  const tasks = intent.data?.tasks ?? []
  if (tasks.length === 0) {
    return (
      <div className="p-intent-panel">
        <EmptyState
          title={t("intent.execution.emptyTitle")}
          description={t("intent.execution.emptyText")}
        />
      </div>
    )
  }
  const jobs = evidence.data?.jobs ?? []
  const verdicts = evidence.data?.verdicts ?? []
  const acceptance = evidence.data?.acceptance ?? null
  const now = Date.now()
  const groups = new Map<string, string[]>()

  for (const task of tasks) {
    const projectId = task.projectId ?? anchorProjectId ?? "unassigned"
    const bucket = groups.get(projectId)
    if (bucket === undefined) groups.set(projectId, [task.id])
    else bucket.push(task.id)
  }
  for (const job of jobs) {
    const jobTaskId = readJobTaskId(job.payload)
    const known = tasks.some((task) => task.id === jobTaskId)
    if (!known) {
      const projectId = anchorProjectId ?? "unassigned"
      const bucket = groups.get(projectId)
      if (bucket === undefined) groups.set(projectId, [])
    }
  }

  const fileEntries = jobs.flatMap((job) => {
    const diff = readDiffSummary(job.result)
    return diff === null ? [] : diff.entries.map((entry) => ({ ...entry, jobId: job.id }))
  })

  return (
    <div className="p-intent-panel">
      <p className="muted">{t("intent.execution.subtitle")}</p>
      {[...groups].map(([projectId, taskIds]) => {
        const groupTasks = taskIds.flatMap((taskIdValue) => {
          const task = tasks.find((entry) => entry.id === taskIdValue)
          return task === undefined ? [] : [task]
        })
        const done = groupTasks.filter(
          (task) =>
            taskState(
              task,
              jobs,
              verdicts,
              taskWorkflowOf(task, workflows.data),
            ) === "done",
        ).length
        const check = acceptance?.projects.find((project) => project.projectId === projectId)
        const checkText = check === undefined ? null : acceptanceProjectText(check)
        const checkPassed = check?.tasks.filter((task) => task.verify === "passed").length ?? 0
        return (
        <section
          key={projectId}
          className="p-intent-block"
          aria-labelledby={`execution-project-${projectId}`}
        >
          <div className="p-intent-group__head">
            <h4 className="p-intent-block__subtitle" id={`execution-project-${projectId}`}>
              {projectKeyOf(projects, projectId)}
            </h4>
            <span className="muted">
              {t("intent.overview.tasksDone", { done, total: groupTasks.length })}
            </span>
            <span className="muted">
              {check === undefined || checkText === null
                ? t("intentScreen.checks.empty")
                : `${t(checkText.key, checkText.vars)} · ${t("intentScreen.checks.count", {
                    passed: checkPassed,
                    total: check.tasks.length,
                  })}`}
            </span>
          </div>
          <ul className="list">
            {taskIds.map((taskIdValue) => {
              const task = tasks.find((entry) => entry.id === taskIdValue)
              if (task === undefined) return null
              const workflow = taskWorkflowOf(task, workflows.data)
              const steps = orderedTaskSteps(task.id, jobs, workflow)
              const workflowTitle =
                workflow === null
                  ? (task.workflow ?? "feature-delivery")
                  : t(workflowTitleKey(workflow.id), { defaultValue: workflow.title })
              return (
                <li key={task.id} className="list__item list__item--stacked">
                  <span className="badge-row">
                    <Link
                      className="p-intent-block__link"
                      to="/intents/$id"
                      params={{ id: intentId }}
                      search={{ panel: "execution", task: task.id }}
                    >
                      {task.title}
                    </Link>
                    <span className="badge">
                      {t("intent.execution.workflowBadge", { workflow: workflowTitle })}
                    </span>
                    <span className="muted">
                      {overview.data?.activeJob?.intentId === intentId
                        ? t("intent.overview.positionNow")
                        : t("intent.overview.positionNext")}
                    </span>
                  </span>
                  <span className="badge-row">
                    {steps.map((step) => {
                      const when = jobTimeInState(step.job, now, locale)
                      return (
                        <span key={step.id} className="badge">
                          {t(`intent.workflowSteps.${step.kind}`, { defaultValue: step.kind })}
                          <StatusBadge
                            label={t(`intent.execution.stepStatuses.${step.job.status}`)}
                            tone={jobTone(step.job.status)}
                          />
                          <span className="muted">{when.text}</span>
                        </span>
                      )
                    })}
                  </span>
                </li>
              )
            })}
          </ul>
        </section>
        )
      })}
      <section className="p-intent-block" id="intent-files" ref={filesRef} aria-labelledby="execution-files">
        <h4 className="p-intent-block__subtitle" id="execution-files">
          {t("intent.overview.filesTitle")}
        </h4>
        {fileEntries.length === 0 ? (
          <p className="muted">{t("intent.overview.filesEmpty")}</p>
        ) : (
          <ul className="list">
            {fileEntries.map((entry) => (
              <li key={`${entry.jobId}-${entry.path}`} className="list__item">
                <code>{entry.path}</code>
                <span className="badge badge--success">+{entry.additions}</span>
                <span className="badge badge--danger">−{entry.deletions}</span>
              </li>
            ))}
          </ul>
        )}
        {fileEntries.length === 0 ? null : (
          <p className="muted">{t("intent.build.diffPrivacy")}</p>
        )}
      </section>
      <p className="muted">{t("intent.execution.note")}</p>
    </div>
  )
}
