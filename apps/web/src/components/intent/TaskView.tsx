import { useState } from "react"
import { useTranslation } from "react-i18next"
import { useApiErrorMessage } from "../../api/errorMessages"
import { isNotFoundError } from "../../api/errors"
import { useEvidence, useFindings, useIntent, usePlan } from "../../api/queries"
import { useWorkflows } from "../../api/readModels"
import { readJobLinks } from "../../api/results"
import type { Finding } from "../../api/types"
import { IntentRow } from "./IntentRow"
import { Disclosure } from "./Disclosure"
import { StatusBadge } from "../StatusBadge"
import { Button } from "../../ui/primitives/Button"
import { findingTone, jobTone } from "../../ui/status"
import { orderedTaskSteps, taskWorkflowOf, workflowTitleKey } from "../../pages/intentWorkflow"
import { jobTimeInState } from "../../pages/intentWorkspace"

const kindLabelKey = (kind: string): string => `intent.workflowSteps.${kind}`

export type TaskViewProps = {
  intentId: string
  taskId: string
  onBack: () => void
}

export const TaskView = ({ intentId, taskId, onBack }: TaskViewProps) => {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? "ru"
  const intent = useIntent(intentId)
  const plan = usePlan(intentId)
  const evidence = useEvidence(intentId)
  const findings = useFindings(intentId)
  const workflows = useWorkflows()
  const apiErrorMessage = useApiErrorMessage()
  const [now] = useState(() => Date.now())

  const backButton = (
    <Button variant="secondary" size="sm" onClick={onBack}>
      {t("intent.task.backToExecution")}
    </Button>
  )

  if (intent.isError || evidence.isError) {
    return (
      <section className="p-intent-block">
        <p className="field__error" role="alert">
          {apiErrorMessage(intent.isError ? intent.error : evidence.error)}
        </p>
      </section>
    )
  }
  if (plan.isError && !isNotFoundError(plan.error)) {
    return (
      <section className="p-intent-block">
        <p className="field__error" role="alert">
          {apiErrorMessage(plan.error)}
        </p>
      </section>
    )
  }
  if (
    intent.data === undefined ||
    intent.isPending ||
    plan.isPending ||
    evidence.isPending ||
    evidence.data === undefined
  ) {
    return (
      <section className="p-intent-block" aria-busy="true">
        <p role="status">{t("common.loading")}</p>
      </section>
    )
  }

  const task = plan.data?.tasks.find((entry) => entry.id === taskId)
  if (task === undefined) {
    return (
      <section className="p-intent-block">
        <h3 className="p-intent-block__title" tabIndex={-1}>
          {t("intent.task.notFound")}
        </h3>
        <p>{backButton}</p>
      </section>
    )
  }
  const reviewers = task.reviewers ?? []
  const jobs = evidence.data.jobs
  const workflow = taskWorkflowOf(task, workflows.data)
  const steps = orderedTaskSteps(task.id, jobs, workflow)
  const reviewJobIds = new Set(
    steps.filter((step) => step.kind === "review").map((step) => step.id),
  )
  const taskFindings: Finding[] = (findings.data?.items ?? []).filter(
    (finding) => finding.jobId !== null && reviewJobIds.has(finding.jobId),
  )
  const workflowSlug = workflow?.id ?? task.workflow ?? "feature-delivery"
  const workflowTitle =
    workflow === null
      ? workflowSlug
      : t(workflowTitleKey(workflow.id), { defaultValue: workflow.title })
  const researchStep = steps.find((step) => step.kind === "research")
  const reportEntry =
    researchStep?.diff?.entries.find((entry) => entry.path.endsWith(".md")) ??
    researchStep?.diff?.entries[0]
  const reportPath = reportEntry?.path ?? null
  const reportLink = researchStep === undefined ? null : readJobLinks(researchStep.job.result).link

  return (
    <section className="p-intent-block p-task-view" aria-labelledby="intent-task-title">
      <header className="p-task-view__header">
        <p className="p-intent-task-header__eyebrow">
          {t("intent.task.taskLabel")} ·{" "}
          {t("intent.execution.workflowBadge", { workflow: workflowTitle })}
        </p>
        <h3 id="intent-task-title" className="p-intent-block__title" tabIndex={-1}>
          {task.title}
        </h3>
        <p>{backButton}</p>
      </header>
      <div className="p-intent-block" aria-labelledby="intent-task-workflow">
        <h4 className="p-intent-block__subtitle" id="intent-task-workflow">
          {t("intent.task.workflowTitle")}
        </h4>
        {steps.length === 0 ? (
          <p className="muted">{t("intent.task.stepsEmpty")}</p>
        ) : (
          <div className="p-intent-tree">
            {steps.map((step) => {
              const when = jobTimeInState(step.job, now, locale)
              const label = t(kindLabelKey(step.kind), { defaultValue: step.kind })
              return (
                <IntentRow
                  key={step.id}
                  depth={0}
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
          </div>
        )}
      </div>
      {reportPath === null ? null : (
        <div className="p-intent-block" aria-labelledby="intent-task-report">
          <h4 className="p-intent-block__subtitle" id="intent-task-report">
            {t("intent.task.researchTitle")}
          </h4>
          <p>
            {reportLink === null ? (
              <code>{reportPath}</code>
            ) : (
              <a href={reportLink}>
                <code>{reportPath}</code>
              </a>
            )}
          </p>
        </div>
      )}
      <div className="p-intent-block" aria-labelledby="intent-task-spec">
        <h4 className="p-intent-block__subtitle" id="intent-task-spec">
          {t("intent.task.specTitle")}
        </h4>
        <pre className="spec-body">{task.spec}</pre>
      </div>
      <div className="p-intent-block" aria-labelledby="intent-task-details">
        <h4 className="p-intent-block__subtitle" id="intent-task-details">
          {t("intent.task.detailsTitle")}
        </h4>
        <dl className="facts">
          <dt>{t("intent.task.dependsOn")}</dt>
          <dd>
            {task.dependsOn.length === 0
              ? t("intent.task.noValue")
              : task.dependsOn.join(", ")}
          </dd>
          <dt>{t("intent.task.files")}</dt>
          <dd>
            {task.paths.length === 0 ? (
              t("intent.task.noValue")
            ) : (
              <span className="badge-row">
                {task.paths.map((path) => (
                  <code key={path}>{path}</code>
                ))}
              </span>
            )}
          </dd>
          <dt>{t(reviewers.length > 1 ? "intent.task.reviewers" : "intent.task.reviewLens")}</dt>
          <dd>{reviewers.length > 0 ? reviewers.join(", ") : task.reviewLens}</dd>
        </dl>
      </div>
      <div className="p-intent-block" aria-labelledby="intent-task-criteria">
        <h4 className="p-intent-block__subtitle" id="intent-task-criteria">
          {t("intent.task.criteriaTitle")}
        </h4>
        {task.acceptance.length === 0 ? (
          <p className="muted">{t("intent.task.noValue")}</p>
        ) : (
          <ul className="list">
            {task.acceptance.map((acId) => (
              <li key={acId} className="list__item">
                <code>{acId}</code>
              </li>
            ))}
          </ul>
        )}
      </div>
      {taskFindings.length === 0 ? null : (
        <Disclosure title={t("intent.findings.title")}>
          <ul className="list">
            {taskFindings.map((finding) => (
              <li key={finding.id} className="list__item list__item--stacked">
                <span className="badge-row">
                  <StatusBadge
                    label={t(
                      finding.severity === "blocking"
                        ? "intent.findings.severityBlocking"
                        : "intent.findings.severityNit",
                    )}
                    tone={findingTone(finding)}
                  />
                  <span className="badge">
                    {t(`intent.findings.classes.${finding.class}`, {
                      defaultValue: finding.class,
                    })}
                  </span>
                  <span className="muted">{finding.role}</span>
                </span>
                <span>{finding.requirement}</span>
              </li>
            ))}
          </ul>
        </Disclosure>
      )}
    </section>
  )
}
