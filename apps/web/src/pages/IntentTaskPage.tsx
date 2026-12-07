import { Link } from "@tanstack/react-router"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { useApiErrorMessage } from "../api/errorMessages"
import { isNotFoundError } from "../api/errors"
import { useEvidence, useFindings, useIntent, usePlan } from "../api/queries"
import { useWorkflows } from "../api/readModels"
import { readJobLinks } from "../api/results"
import type { Finding } from "../api/types"
import { IntentRow } from "../components/intent/IntentRow"
import { Disclosure } from "../components/intent/Disclosure"
import { StatusBadge } from "../components/StatusBadge"
import { Breadcrumbs } from "../ui/primitives/Breadcrumbs"
import { Button } from "../ui/primitives/Button"
import { findingTone, jobTone } from "../ui/status"
import { orderedTaskSteps, taskWorkflowOf, workflowTitleKey } from "./intentWorkflow"
import { jobTimeInState } from "./intentWorkspace"

const kindLabelKey = (kind: string): string => `intent.workflowSteps.${kind}`

export const IntentTaskPage = ({ intentId, taskId }: { intentId: string; taskId: string }) => {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? "ru"
  const intent = useIntent(intentId)
  const plan = usePlan(intentId)
  const evidence = useEvidence(intentId)
  const findings = useFindings(intentId)
  const workflows = useWorkflows()
  const apiErrorMessage = useApiErrorMessage()
  const [now] = useState(() => Date.now())

  const backLink = (
    <Link
      className="p-button p-button--secondary p-button--sm"
      to="/intents/$id/execution"
      params={{ id: intentId }}
    >
      {t("intent.task.backToExecution")}
    </Link>
  )

  const errorState = (error: unknown, onRetry: () => void) => (
    <section className="p-screen">
      <p className="field__error" role="alert">
        {apiErrorMessage(error)}
      </p>
      <Button variant="secondary" onClick={onRetry}>
        {t("intents.retry")}
      </Button>
    </section>
  )

  const notFoundState = (
    <section className="p-screen">
      <h1 id="intent-task-title" tabIndex={-1}>
        {t("intent.task.notFound")}
      </h1>
      <p>{backLink}</p>
    </section>
  )

  if (intent.isError) return errorState(intent.error, () => void intent.refetch())
  if (plan.isError) {
    if (isNotFoundError(plan.error)) return notFoundState
    return errorState(plan.error, () => void plan.refetch())
  }
  if (evidence.isError) return errorState(evidence.error, () => void evidence.refetch())

  if (
    intent.data === undefined ||
    intent.isPending ||
    plan.isPending ||
    plan.data === undefined ||
    evidence.isPending ||
    evidence.data === undefined
  ) {
    return (
      <section className="p-screen" aria-busy="true">
        <p role="status">{t("common.loading")}</p>
      </section>
    )
  }

  const detail = intent.data
  const task = plan.data.tasks.find((entry) => entry.id === taskId)
  if (task === undefined) return notFoundState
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
    <section className="p-screen">
      <Breadcrumbs
        label={t("intent.breadcrumbs.label")}
        items={[
          { label: t("intent.breadcrumbs.root"), href: "/intents" },
          { label: detail.intent.title, href: `/intents/${intentId}` },
          { label: t("intent.tabs.execution"), href: `/intents/${intentId}/execution` },
          { label: task.title },
        ]}
      />
      <header className="p-intent-task-header">
        <p className="p-intent-task-header__eyebrow">
          {t("intent.task.taskLabel")} · {t("intent.execution.workflowBadge", { workflow: workflowTitle })}
        </p>
        <h1 id="intent-task-title" tabIndex={-1}>
          {task.title}
        </h1>
        <p className="p-intent-task-header__meta">
          <span className="badge">
            {t("intent.execution.workflowBadge", { workflow: workflowTitle })}
          </span>
          {backLink}
        </p>
      </header>
      <div className="p-intent-tab-surface">
        <section className="p-intent-block" aria-labelledby="intent-task-workflow">
          <h2 className="p-intent-block__title" id="intent-task-workflow">
            {t("intent.task.workflowTitle")}
          </h2>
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
          {steps.map((step) => {
            const diff = step.diff
            if (diff === null) return null
            return (
              <Disclosure
                key={`diff-${step.id}`}
                title={
                  <>
                    {t("intent.build.diffTitle")} ·{" "}
                    {t(kindLabelKey(step.kind), { defaultValue: step.kind })}
                  </>
                }
              >
                <ul className="list">
                  {diff.entries.map((entry) => (
                    <li key={`${entry.path}-${entry.status}`} className="list__item">
                      <code>{entry.path}</code>
                      <span className="badge badge--success">+{entry.additions}</span>
                      <span className="badge badge--danger">−{entry.deletions}</span>
                    </li>
                  ))}
                </ul>
                <p className="muted">{t("intent.build.diffPrivacy")}</p>
              </Disclosure>
            )
          })}
        </section>
        {reportPath === null ? null : (
          <section className="p-intent-block" aria-labelledby="intent-task-report">
            <h2 className="p-intent-block__title" id="intent-task-report">
              {t("intent.task.researchTitle")}
            </h2>
            <p>
              {reportLink === null ? (
                <code>{reportPath}</code>
              ) : (
                <a href={reportLink}>
                  <code>{reportPath}</code>
                </a>
              )}
            </p>
          </section>
        )}
        <section className="p-intent-block" aria-labelledby="intent-task-spec">
          <h2 className="p-intent-block__title" id="intent-task-spec">
            {t("intent.task.specTitle")}
          </h2>
          <pre className="spec-body">{task.spec}</pre>
        </section>
        <section className="p-intent-block" aria-labelledby="intent-task-details">
          <h2 className="p-intent-block__title" id="intent-task-details">
            {t("intent.task.detailsTitle")}
          </h2>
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
        </section>
        <section className="p-intent-block" aria-labelledby="intent-task-criteria">
          <h2 className="p-intent-block__title" id="intent-task-criteria">
            {t("intent.task.criteriaTitle")}
          </h2>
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
        </section>
        {findings.isError ? (
          <p className="field__error" role="alert">
            {apiErrorMessage(findings.error)}
          </p>
        ) : null}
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
      </div>
    </section>
  )
}
