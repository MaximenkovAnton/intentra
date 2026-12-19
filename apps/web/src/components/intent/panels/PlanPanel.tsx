import { Link } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"
import type { ProjectRef } from "@intentra/contracts"
import { useApiErrorMessage } from "../../../api/errorMessages"
import { useEvidence, usePlan } from "../../../api/queries"
import { useRunnerList, useWorkflows } from "../../../api/readModels"
import { readJobTaskId } from "../../../api/results"
import { StatusBadge } from "../../StatusBadge"
import { EmptyState } from "../../../ui/primitives/EmptyState"
import {
  acceptanceProjectText,
  projectGroups,
  projectKeyOf,
} from "../../../pages/intentScreen"
import { taskState, verifyFailureReasons } from "../../../pages/intentWorkspace"
import { taskWorkflowOf } from "../../../pages/intentWorkflow"

export type PlanPanelProps = {
  intentId: string
  projects: readonly ProjectRef[]
  anchorProjectId: string | null
}

export const PlanPanel = ({ intentId, projects, anchorProjectId }: PlanPanelProps) => {
  const { t } = useTranslation()
  const plan = usePlan(intentId)
  const evidence = useEvidence(intentId)
  const workflows = useWorkflows()
  const runners = useRunnerList()
  const apiErrorMessage = useApiErrorMessage()
  const groups = projectGroups(plan.data?.tasks ?? [], anchorProjectId)

  if (plan.isPending) {
    return (
      <div className="p-intent-panel" aria-busy="true">
        <p role="status">{t("common.loading")}</p>
      </div>
    )
  }
  if (plan.isError) {
    return (
      <div className="p-intent-panel">
        <p className="field__error" role="alert">
          {apiErrorMessage(plan.error)}
        </p>
      </div>
    )
  }
  if (plan.data === undefined || plan.data.tasks.length === 0) {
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

  return (
    <div className="p-intent-panel">
      <p className="muted">{t("intent.execution.subtitle")}</p>
      {groups.map((group) => {
        const done = group.tasks.filter(
          (task) =>
            taskState(task, jobs, verdicts, taskWorkflowOf(task, workflows.data)) === "done",
        ).length
        const check = acceptance?.projects.find((project) => project.projectId === group.projectId)
        const checkText = check === undefined ? null : acceptanceProjectText(check)
        const checkPassed = check?.tasks.filter((task) => task.verify === "passed").length ?? 0
        return (
        <section
          key={group.projectId}
          className="p-intent-block"
          aria-labelledby={`plan-project-${group.projectId}`}
        >
          <div className="p-intent-group__head">
            <h4 className="p-intent-block__subtitle" id={`plan-project-${group.projectId}`}>
              {projectKeyOf(projects, group.projectId)}
            </h4>
            <span className="muted">
              {t("intent.overview.tasksDone", { done, total: group.tasks.length })}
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
            {group.tasks.map((task) => {
              const workflow = taskWorkflowOf(task, workflows.data)
              const state = taskState(task, jobs, verdicts, workflow)
              const problems = verifyFailureReasons(task.id, jobs)
              const runnerIds = jobs
                .filter((job) => readJobTaskId(job.payload) === task.id)
                .map((job) => job.runnerId)
              const runner = runnerIds
                .map((runnerId) => runners.data?.items.find((entry) => entry.id === runnerId))
                .find((entry) => entry !== undefined)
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
                    {task.projectId === null ? null : (
                      <span className="badge">{projectKeyOf(projects, task.projectId ?? null)}</span>
                    )}
                    {runner === undefined ? null : (
                      <span className="muted">{runner.name}</span>
                    )}
                  </span>
                  <span className="muted">
                    {t("intent.task.dependsOn")}:{" "}
                    {task.dependsOn.length === 0 ? t("intent.task.noValue") : task.dependsOn.join(", ")}
                  </span>
                  {problems.length === 0 ? null : (
                    <span className="muted">
                      {t("intent.execution.verifyReasonsLabel")}: {problems.length}
                    </span>
                  )}
                </li>
              )
            })}
          </ul>
        </section>
        )
      })}
    </div>
  )
}
