import { useTranslation } from "react-i18next"
import type { ProjectRef } from "@intentra/contracts"
import { useApiErrorMessage } from "../../../api/errorMessages"
import { useEvidence, usePlan } from "../../../api/queries"
import { readJobKind, readJobTaskId } from "../../../api/results"
import type { Job } from "../../../api/types"
import { StatusBadge } from "../../StatusBadge"
import { jobTone } from "../../../ui/status"
import { formatRelativeTime } from "../../../i18n/time"
import { acceptanceProjectText, jobProjectId, projectKeyOf } from "../../../pages/intentScreen"
import { groupedGates } from "../../../pages/intentWorkspace"
import { GateGroups } from "../GateGroups"

export type ChecksPanelProps = {
  intentId: string
  projects: readonly ProjectRef[]
  anchorProjectId: string | null
}

export const ChecksPanel = ({ intentId, projects, anchorProjectId }: ChecksPanelProps) => {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? "ru"
  const evidence = useEvidence(intentId)
  const plan = usePlan(intentId)
  const apiErrorMessage = useApiErrorMessage()

  if (evidence.isPending) {
    return (
      <div className="p-intent-panel" aria-busy="true">
        <p role="status">{t("common.loading")}</p>
      </div>
    )
  }
  if (evidence.isError) {
    return (
      <div className="p-intent-panel">
        <p className="field__error" role="alert">
          {apiErrorMessage(evidence.error)}
        </p>
      </div>
    )
  }

  const acceptance = evidence.data?.acceptance ?? null
  const gates = evidence.data?.gates ?? []
  const jobs = evidence.data?.jobs ?? []
  const planTasks = plan.data?.tasks ?? []
  const now = new Date()
  const grouped = groupedGates(gates, jobs, planTasks, anchorProjectId)
  const jobGroups = new Map<string, { projectId: string | null; jobs: Job[] }>()
  for (const job of jobs) {
    const projectId = jobProjectId(job, planTasks, anchorProjectId)
    const key = projectId ?? "unassigned"
    const bucket = jobGroups.get(key)
    if (bucket === undefined) jobGroups.set(key, { projectId, jobs: [job] })
    else bucket.jobs.push(job)
  }
  const projectLabel = (projectId: string | null): string => {
    if (projectId === null) return t("intentScreen.unassigned")
    return projectKeyOf(projects, projectId) || t("intentScreen.unassigned")
  }

  return (
    <div className="p-intent-panel">
      <section className="p-intent-block" aria-labelledby="checks-projects">
        <h4 className="p-intent-block__subtitle" id="checks-projects">
          {t("intentScreen.checks.projects")}
        </h4>
        {acceptance === null || acceptance.projects.length === 0 ? (
          <p className="muted">{t("intentScreen.checks.empty")}</p>
        ) : (
          acceptance.projects.map((project) => {
            const text = acceptanceProjectText(project)
            return (
              <section
                key={project.projectId}
                className="p-acceptance__group"
                aria-labelledby={`checks-project-${project.projectId}`}
              >
                <div className="p-acceptance__header">
                  <h5
                    className="p-intent-block__subtitle"
                    id={`checks-project-${project.projectId}`}
                  >
                    {project.projectKey}
                  </h5>
                  <span className="muted">{t(text.key, text.vars)}</span>
                </div>
                {project.tasks.length === 0 ? null : (
                  <span className="badge-row">
                    {project.tasks.map((task) => (
                      <span key={task.taskId} className="badge">
                        {task.title}
                        <StatusBadge
                          label={t(`intentScreen.verify.${task.verify}`)}
                          tone={
                            task.verify === "passed"
                              ? "success"
                              : task.verify === "failed"
                                ? "danger"
                                : "warning"
                          }
                        />
                      </span>
                    ))}
                  </span>
                )}
              </section>
            )
          })
        )}
      </section>
      <section className="p-intent-block" aria-labelledby="checks-gates">
        <h4 className="p-intent-block__subtitle" id="checks-gates">
          {t("intent.acceptance.gatesTitle")}
        </h4>
        <GateGroups
          groups={grouped.groups.map((group) => ({
            projectId: group.projectId,
            label: group.projectKey ?? projectLabel(group.projectId),
            gates: group.gates,
          }))}
          fallback={grouped.fallback}
          fallbackLabel={t("intentScreen.checks.fallback")}
          emptyLabel={t("intent.evidence.gatesEmpty")}
          idPrefix="checks-gates"
        />
      </section>
      <section className="p-intent-block" aria-labelledby="checks-jobs">
        <h4 className="p-intent-block__subtitle" id="checks-jobs">
          {t("intentScreen.checks.jobs")}
        </h4>
        {jobGroups.size === 0 ? (
          <p className="muted">{t("intentScreen.checks.empty")}</p>
        ) : (
          [...jobGroups].map(([key, group]) => (
            <section
              key={key}
              className="p-acceptance__group"
              aria-labelledby={`checks-jobs-${key}`}
            >
              <div className="p-acceptance__header">
                <h5 className="p-intent-block__subtitle" id={`checks-jobs-${key}`}>
                  {projectLabel(group.projectId)}
                </h5>
              </div>
              <ul className="list">
                {group.jobs.map((job) => {
                  const kind = readJobKind(job.payload)
                  const kindLabel =
                    kind === null
                      ? t("intentScreen.checks.job")
                      : t(`intent.rail.nodes.${kind}`, {
                          defaultValue: t("intentScreen.checks.job"),
                        })
                  const taskId = readJobTaskId(job.payload)
                  const task = planTasks.find((entry) => entry.id === taskId)
                  return (
                    <li key={job.id} className="list__item">
                      <span className="badge-row">
                        <StatusBadge
                          label={t(`intent.execution.stepStatuses.${job.status}`)}
                          tone={jobTone(job.status)}
                        />
                        <span>{kindLabel}</span>
                        {task === undefined ? null : (
                          <span className="muted">{task.title}</span>
                        )}
                        <time dateTime={job.createdAt}>
                          {formatRelativeTime(job.createdAt, now, locale)}
                        </time>
                      </span>
                    </li>
                  )
                })}
              </ul>
            </section>
          ))
        )}
      </section>
    </div>
  )
}
