import { useState } from "react"
import type { FormEvent } from "react"
import { useTranslation } from "react-i18next"
import type { ProjectRef } from "@intentra/contracts"
import { useApiErrorMessage } from "../../../api/errorMessages"
import {
  useEvidence,
  useFindings,
  useIntent,
  usePlan,
  useReworkIntent,
  useSpec,
} from "../../../api/queries"
import type { Finding, ReworkIntentInput, SpecBundle, Verdict } from "../../../api/types"
import { StatusBadge } from "../../StatusBadge"
import { AcceptanceRowBadge } from "../AcceptanceRowBadge"
import { Disclosure } from "../Disclosure"
import { formatDuration, formatNumber } from "../../../i18n/format"
import { formatRelativeTime } from "../../../i18n/time"
import { Button } from "../../../ui/primitives/Button"
import { CodeChip } from "../../../ui/primitives/CodeChip"
import { EmptyState } from "../../../ui/primitives/EmptyState"
import { Textarea } from "../../../ui/primitives/Field"
import { Listbox } from "../../../ui/primitives/Listbox"
import { findingTone } from "../../../ui/status"
import {
  acceptanceProjectText,
  criteriaGroups,
  jobProjectId,
  projectKeyOf,
} from "../../../pages/intentScreen"
import { acceptanceView, groupedGates } from "../../../pages/intentWorkspace"
import { readDiffSummary } from "../../../api/results"
import { GateGroups } from "../GateGroups"

const SPEC_TONE: Record<SpecBundle["spec"]["status"], "neutral" | "warning" | "success"> = {
  draft: "neutral",
  in_review: "warning",
  approved: "success",
  superseded: "neutral",
}

const VERDICT_TONE: Record<Verdict["decision"], "success" | "warning" | "danger"> = {
  approve: "success",
  changes: "warning",
  block: "danger",
}

const SEVERITY_KEY: Record<Finding["severity"], string> = {
  blocking: "intent.findings.severityBlocking",
  nit: "intent.findings.severityNit",
}

const ReworkForm = ({ intentId, onClose }: { intentId: string; onClose: () => void }) => {
  const { t } = useTranslation()
  const rework = useReworkIntent(intentId)
  const apiErrorMessage = useApiErrorMessage()
  const [reason, setReason] = useState("")
  const [target, setTarget] = useState<ReworkIntentInput["target"]>("build")
  const [error, setError] = useState<string | null>(null)

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const trimmed = reason.trim()
    if (trimmed === "") {
      setError(t("intent.actions.reworkReasonRequired"))
      return
    }
    setError(null)
    rework.mutate({ reason: trimmed, target }, { onSuccess: () => onClose() })
  }

  return (
    <form className="p-intent-rework" onSubmit={submit} noValidate>
      <Textarea
        label={t("intent.actions.reworkReason")}
        value={reason}
        error={error ?? undefined}
        onChange={(event) => setReason(event.target.value)}
      />
      <Listbox
        label={t("intent.actions.reworkTarget")}
        value={target}
        onValueChange={(next) => {
          if (next === "build" || next === "plan") setTarget(next)
        }}
        options={[
          { value: "build", label: t("intent.actions.targets.build") },
          { value: "plan", label: t("intent.actions.targets.plan") },
        ]}
      />
      {rework.isError ? (
        <p className="field__error" role="alert">
          {apiErrorMessage(rework.error)}
        </p>
      ) : null}
      <div className="p-screen__actions">
        <Button type="submit" variant="primary" loading={rework.isPending}>
          {t("intent.actions.reworkSubmit")}
        </Button>
        <Button variant="ghost" onClick={onClose}>
          {t("common.cancel")}
        </Button>
      </div>
    </form>
  )
}

export type AcceptancePanelProps = {
  intentId: string
  projects: readonly ProjectRef[]
  anchorProjectId: string | null
  canManage: boolean
  onRequestAccept: () => void
}

export const AcceptancePanel = ({
  intentId,
  projects,
  anchorProjectId,
  canManage,
  onRequestAccept,
}: AcceptancePanelProps) => {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? "ru"
  const intent = useIntent(intentId)
  const evidence = useEvidence(intentId)
  const spec = useSpec(intentId)
  const findings = useFindings(intentId)
  const plan = usePlan(intentId)
  const apiErrorMessage = useApiErrorMessage()
  const [isReworking, setIsReworking] = useState(false)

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

  const data = evidence.data
  const acceptance = data.acceptance
  const view = acceptanceView(data, spec.data)
  const status = intent.data?.intent.status
  const awaiting = status === "awaiting_acceptance"
  const now = Date.now()
  const jobById = new Map(data.jobs.map((job) => [job.id, job]))
  const verdictTime = (jobId: string): string => {
    const job = jobById.get(jobId)
    const at = job?.finishedAt ?? job?.startedAt ?? job?.createdAt ?? null
    return at === null ? t("intent.acceptance.noTime") : formatRelativeTime(at, new Date(now), locale)
  }
  const findingsItems = findings.data?.items ?? data.findings
  const research = data.research
  const planTasks = plan.data?.tasks ?? []
  const grouped = groupedGates(data.gates, data.jobs, planTasks, anchorProjectId)
  const projectLabel = (
    projectId: string | null,
    projectKey: string | null = null,
  ): string => {
    if (projectId === null) return t("intentScreen.unassigned")
    const known = acceptance?.projects.find((project) => project.projectId === projectId)
    return (
      projectKey ??
      known?.projectKey ??
      (projectKeyOf(projects, projectId) || t("intentScreen.unassigned"))
    )
  }
  const criteria = criteriaGroups(view.rows, planTasks, anchorProjectId)
  const fileEntries = data.jobs.flatMap((job) => {
    const diff = readDiffSummary(job.result)
    const projectId = jobProjectId(job, planTasks, anchorProjectId)
    return diff === null
      ? []
      : diff.entries.map((entry) => ({ ...entry, jobId: job.id, projectId }))
  })
  const fileGroups = new Map<string, typeof fileEntries>()
  for (const entry of fileEntries) {
    const key = entry.projectId ?? "unassigned"
    const bucket = fileGroups.get(key)
    if (bucket === undefined) fileGroups.set(key, [entry])
    else bucket.push(entry)
  }
  const readyProjects =
    acceptance?.projects.filter((project) => project.state === "passed").length ?? 0
  const totalProjects = acceptance?.projects.length ?? 0
  const taskChecks = acceptance?.projects.flatMap((project) => project.tasks) ?? []
  const passedTaskChecks = taskChecks.filter((task) => task.verify === "passed").length

  return (
    <div className="p-intent-panel">
      <dl className="p-intent-panel__stats">
        <div className="p-intent-panel__stat">
          <dt>{t("intentScreen.acceptance.readyProjects")}</dt>
          <dd>
            {readyProjects} / {totalProjects}
          </dd>
        </div>
        <div className="p-intent-panel__stat">
          <dt>{t("intentScreen.acceptance.statsChecks")}</dt>
          <dd>
            {passedTaskChecks} / {taskChecks.length}
          </dd>
        </div>
        <div className="p-intent-panel__stat">
          <dt>{t("intentScreen.acceptance.statsFiles")}</dt>
          <dd>{fileEntries.length}</dd>
        </div>
      </dl>
      {research === null ? null : (
        <section className="p-intent-block" aria-labelledby="acceptance-research-title">
          <h4 className="p-intent-block__subtitle" id="acceptance-research-title">
            {t("intent.acceptance.researchTitle")}
          </h4>
          <p>{research.summary}</p>
          {research.files.length === 0 ? null : (
            <ul className="list">
              {research.files.map((file) => (
                <li key={file} className="list__item">
                  <code>{file}</code>
                </li>
              ))}
            </ul>
          )}
          <p>
            <span className="field__label">{t("intent.acceptance.researchPath")}</span>{" "}
            {research.prUrl === null ? (
              <code>{research.reportPath}</code>
            ) : (
              <a href={research.prUrl}>
                <code>{research.reportPath}</code>
              </a>
            )}
          </p>
        </section>
      )}
      {acceptance === null ? null : (
        <section className="p-intent-block" aria-labelledby="acceptance-projects-title">
          <h4 className="p-intent-block__subtitle" id="acceptance-projects-title">
            {t("intentScreen.acceptance.projects")}
          </h4>
          {acceptance.projects.length === 0 ? (
            <p className="muted">{t("intentScreen.checks.empty")}</p>
          ) : (
          <ul className="list">
            {acceptance.projects.map((project) => {
              const text = acceptanceProjectText(project)
              return (
                <li key={project.projectId} className="list__item list__item--stacked">
                  <span className="badge-row">
                    <code>{project.projectKey}</code>
                    <span>{t(text.key, text.vars)}</span>
                  </span>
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
                </li>
              )
            })}
          </ul>
          )}
        </section>
      )}
      <section className="p-intent-block" aria-labelledby="acceptance-dod-title">
        <div className="p-acceptance__header">
          <h4 id="acceptance-dod-title" className="p-intent-block__subtitle">
            {t("intent.acceptance.dodTitle")}
          </h4>
          {view.source === "none" ? null : (
            <span className="p-acceptance__count">
              {t("intent.acceptance.metOfTotal", { met: view.met, total: view.total })}
            </span>
          )}
        </div>
        {view.source === "none" ? (
          <EmptyState
            title={t("intent.acceptance.empty")}
            description={t("intent.spec.notReadyHint")}
          />
        ) : (
          criteria.map((group) => {
            const met = group.rows.filter(
              (row) => row.status === "passed" || row.status === "waived",
            ).length
            const label = projectLabel(group.projectId, group.projectKey)
            return (
              <section
                key={group.projectId ?? "unassigned"}
                className="p-acceptance__group"
                aria-labelledby={`acceptance-criteria-${group.projectId ?? "unassigned"}`}
              >
                <div className="p-acceptance__header">
                  <h5
                    className="p-intent-block__subtitle"
                    id={`acceptance-criteria-${group.projectId ?? "unassigned"}`}
                  >
                    {label}
                  </h5>
                  <span className="muted">
                    {t("intent.acceptance.metOfTotal", { met, total: group.rows.length })}
                  </span>
                </div>
                <ul className="p-acceptance__rows">
                  {group.rows.map((row) => (
                    <li key={row.acId} className="p-acceptance__row">
                      <code data-cell>{row.acId}</code>
                      <span className="p-acceptance__text" data-cell>
                        {row.text}
                      </span>
                      {row.testRef === null ? null : (
                        <CodeChip
                          value={row.testRef}
                          copyLabel={t("common.copy")}
                          copiedLabel={t("common.copied")}
                        />
                      )}
                      <span data-cell>
                        <AcceptanceRowBadge status={row.status} />
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            )
          })
        )}
      </section>
      <section className="p-intent-block" aria-labelledby="acceptance-gates-title">
        <h4 id="acceptance-gates-title" className="p-intent-block__subtitle">
          {t("intent.acceptance.gatesTitle")}
        </h4>
        <GateGroups
          groups={grouped.groups.map((group) => ({
            projectId: group.projectId,
            label: projectLabel(group.projectId, group.projectKey),
            gates: group.gates,
          }))}
          fallback={grouped.fallback}
          fallbackLabel={t("intentScreen.checks.fallback")}
          emptyLabel={t("intent.evidence.gatesEmpty")}
          idPrefix="acceptance-gates"
        />
      </section>
      <section className="p-intent-block" aria-labelledby="acceptance-verdicts-title">
        <h4 id="acceptance-verdicts-title" className="p-intent-block__subtitle">
          {t("intent.acceptance.verdictsTitle")}
        </h4>
        {data.verdicts.length === 0 ? (
          <p className="muted">{t("intent.evidence.verdictsEmpty")}</p>
        ) : (
          <ul className="p-acceptance__rows">
            {data.verdicts.map((verdict) => (
              <li key={verdict.id} className="p-acceptance__row">
                <span className="p-acceptance__text">{verdict.role}</span>
                <StatusBadge
                  label={t(`intent.critic.decisions.${verdict.decision}`)}
                  tone={VERDICT_TONE[verdict.decision]}
                />
                <span>{t("intent.acceptance.round", { round: verdict.round })}</span>
                <span className="muted" title={t("intent.time.finished")}>
                  {verdictTime(verdict.jobId)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      {findingsItems.length === 0 ? null : (
        <Disclosure title={t("intent.findings.title")}>
          <ul className="p-acceptance__rows">
            {findingsItems.map((finding) => (
              <li key={finding.id} className="p-acceptance__row">
                <span className="p-acceptance__text">
                  <span className="field__label">{finding.requirement}</span>{" "}
                  <span className="muted">{finding.role}</span>
                </span>
                <StatusBadge
                  label={t(SEVERITY_KEY[finding.severity])}
                  tone={findingTone(finding)}
                />
                <span className="badge">
                  {t(`intent.findings.classes.${finding.class}`, {
                    defaultValue: finding.class,
                  })}
                </span>
              </li>
            ))}
          </ul>
        </Disclosure>
      )}
      <section className="p-intent-block" id="acceptance-files" aria-labelledby="acceptance-files-title">
        <h4 id="acceptance-files-title" className="p-intent-block__subtitle">
          {t("intent.overview.filesTitle")}
        </h4>
        {fileGroups.size === 0 ? (
          <p className="muted">{t("intent.overview.filesEmpty")}</p>
        ) : (
          [...fileGroups].map(([projectKey, entries]) => {
            const projectId = projectKey === "unassigned" ? null : projectKey
            return (
              <section
                key={projectKey}
                className="p-acceptance__group"
                aria-labelledby={`acceptance-files-${projectKey}`}
              >
                <div className="p-acceptance__header">
                  <h5
                    className="p-intent-block__subtitle"
                    id={`acceptance-files-${projectKey}`}
                  >
                    {projectLabel(projectId)}
                  </h5>
                  <span className="muted">
                    {t(`intentScreen.acceptance.changedFiles`, { count: entries.length })}
                  </span>
                </div>
                <ul className="list">
                  {entries.map((entry) => (
                    <li key={`${entry.jobId}-${entry.path}`} className="list__item">
                      <code>{entry.path}</code>
                      <span className="badge badge--success">+{entry.additions}</span>
                      <span className="badge badge--danger">−{entry.deletions}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )
          })
        )}
        <p className="muted">{t("intent.build.diffPrivacy")}</p>
      </section>
      <section className="p-intent-block" aria-labelledby="acceptance-spec-title">
        <h4 id="acceptance-spec-title" className="p-intent-block__subtitle">
          {t("intent.acceptance.specTitle")}
        </h4>
        {spec.data === undefined ? null : (
          <dl className="facts">
            <dt>{t("intent.spec.version")}</dt>
            <dd>v{spec.data.spec.version}</dd>
            <dt>{t("intent.spec.status")}</dt>
            <dd>
              <StatusBadge
                label={t(`intent.spec.statuses.${spec.data.spec.status}`)}
                tone={SPEC_TONE[spec.data.spec.status]}
              />
            </dd>
            <dt>{t("intent.spec.sha")}</dt>
            <dd>
              <CodeChip
                value={spec.data.spec.sha256}
                maxChars={8}
                copyLabel={t("common.copy")}
                copiedLabel={t("common.copied")}
              />
            </dd>
          </dl>
        )}
      </section>
      <section className="p-intent-block" aria-labelledby="acceptance-result-title">
        <h4 id="acceptance-result-title" className="p-intent-block__subtitle">
          {t("intent.acceptance.resultTitle")}
        </h4>
        <p className="p-acceptance__consequence">{t("intent.acceptance.consequence")}</p>
        {awaiting && canManage && !findings.isError ? (
          <Button variant="primary" onClick={onRequestAccept}>
            {t("intent.actions.accept")}
          </Button>
        ) : null}
        {awaiting && canManage && findings.isError ? (
          <p className="field__error" role="alert">
            {apiErrorMessage(findings.error)}
          </p>
        ) : null}
        {awaiting && !canManage ? (
          <p className="hint">{t("intent.acceptance.acceptOnlyOwner")}</p>
        ) : null}
        {canManage && awaiting && !isReworking ? (
          <Button variant="secondary" onClick={() => setIsReworking(true)}>
            {t("intent.actions.rework")}
          </Button>
        ) : null}
        {isReworking ? (
          <ReworkForm intentId={intentId} onClose={() => setIsReworking(false)} />
        ) : null}
      </section>
      <Disclosure title={t("intent.acceptance.metricsTitle")}>
        <dl className="facts">
          <dt>{t("intent.evidence.duration")}</dt>
          <dd>
            {data.metrics.durationMs === null
              ? t("common.notAvailable")
              : formatDuration(data.metrics.durationMs, locale)}
          </dd>
          <dt>{t("intent.evidence.humanWait")}</dt>
          <dd>{formatDuration(data.metrics.humanWaitMs, locale)}</dd>
          <dt>{t("intent.evidence.attempts")}</dt>
          <dd>{data.metrics.attempts}</dd>
          <dt>{t("intent.evidence.inputTokens")}</dt>
          <dd>{formatNumber(data.metrics.inputTokens, locale)}</dd>
          <dt>{t("intent.evidence.outputTokens")}</dt>
          <dd>{formatNumber(data.metrics.outputTokens, locale)}</dd>
          <dt>{t("intent.evidence.gatesSummary")}</dt>
          <dd>
            {t("intent.evidence.gatesCounts", {
              pass: data.metrics.gates.pass,
              fail: data.metrics.gates.fail,
              skipped: data.metrics.gates.skipped,
            })}
          </dd>
        </dl>
      </Disclosure>
    </div>
  )
}
