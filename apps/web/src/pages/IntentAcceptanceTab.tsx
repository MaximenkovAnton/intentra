import { useTranslation } from "react-i18next"
import { useApiErrorMessage } from "../api/errorMessages"
import { useAcceptIntent, useEvidence, useFindings, useIntent, useSpec } from "../api/queries"
import { useMeContext } from "../api/readModels"
import type { Finding, SpecBundle, Verdict } from "../api/types"
import { canManage } from "../auth/permissions"
import { StatusBadge } from "../components/StatusBadge"
import { AcceptanceRowBadge } from "../components/intent/AcceptanceRowBadge"
import { Disclosure } from "../components/intent/Disclosure"
import { formatDuration, formatNumber } from "../i18n/format"
import { formatElapsedClock, formatRelativeTime } from "../i18n/time"
import { Button } from "../ui/primitives/Button"
import { CodeChip } from "../ui/primitives/CodeChip"
import { EmptyState } from "../ui/primitives/EmptyState"
import { findingTone, gateTone } from "../ui/status"
import type { Tone } from "../ui/status"
import { acceptanceView, projectRole } from "./intentWorkspace"

const SPEC_TONE: Record<SpecBundle["spec"]["status"], Tone> = {
  draft: "neutral",
  in_review: "warning",
  approved: "success",
  superseded: "neutral",
}

const VERDICT_TONE: Record<Verdict["decision"], Tone> = {
  approve: "success",
  changes: "warning",
  block: "danger",
}

const SEVERITY_KEY: Record<Finding["severity"], string> = {
  blocking: "intent.findings.severityBlocking",
  nit: "intent.findings.severityNit",
}

export const IntentAcceptanceTab = ({ intentId }: { intentId: string }) => {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? "ru"
  const intent = useIntent(intentId)
  const evidence = useEvidence(intentId)
  const spec = useSpec(intentId)
  const findings = useFindings(intentId)
  const context = useMeContext()
  const accept = useAcceptIntent(intentId)
  const apiErrorMessage = useApiErrorMessage()

  if (evidence.isPending) {
    return (
      <div className="p-intent-tab-surface" aria-busy="true">
        <p role="status">{t("common.loading")}</p>
      </div>
    )
  }

  if (evidence.isError) {
    return (
      <div className="p-intent-tab-surface">
        <p className="field__error" role="alert">
          {t("intent.loadError")}
        </p>
        <Button
          variant="secondary"
          onClick={() => {
            void evidence.refetch()
          }}
        >
          {t("intent.overview.retry")}
        </Button>
      </div>
    )
  }

  const data = evidence.data
  const metrics = data.metrics
  const view = acceptanceView(data, spec.data)
  const now = Date.now()
  const status = intent.data?.intent.status
  const manage = canManage(projectRole(context.data, intent.data?.intent.projectId, intent.data?.intent.workspaceKey))
  const awaiting = status === "awaiting_acceptance"
  const jobById = new Map(data.jobs.map((job) => [job.id, job]))
  const verdictTime = (jobId: string): string => {
    const job = jobById.get(jobId)
    const at = job?.finishedAt ?? job?.startedAt ?? job?.createdAt ?? null
    return at === null ? t("intent.acceptance.noTime") : formatRelativeTime(at, new Date(now), locale)
  }
  const findingsItems = findings.data?.items ?? data.findings
  const research = data.research ?? null
  const hideDod = research !== null && (data.acceptance ?? null) === null

  return (
    <div className="p-intent-tab-surface">
      {research === null ? null : (
        <section className="p-intent-block" aria-labelledby="acceptance-research-title">
          <h2 id="acceptance-research-title" className="p-intent-block__title">
            {t("intent.acceptance.researchTitle")}
          </h2>
          <p>{research.summary}</p>
          {research.files.length === 0 ? null : (
            <>
              <h3 className="p-intent-block__subtitle">
                {t("intent.acceptance.researchFiles")}
              </h3>
              <ul className="list">
                {research.files.map((file) => (
                  <li key={file} className="list__item">
                    <code>{file}</code>
                  </li>
                ))}
              </ul>
            </>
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
      {hideDod ? null : (
      <section className="p-intent-block" aria-labelledby="acceptance-dod-title">
        <div className="p-acceptance__header">
          <h2 id="acceptance-dod-title" className="p-intent-block__title">
            {t("intent.acceptance.dodTitle")}
          </h2>
          {view.source === "none" ? null : (
            <span className="p-acceptance__count">
              {t("intent.acceptance.metOfTotal", { met: view.met, total: view.total })}
            </span>
          )}
        </div>
        {view.source === "spec" ? (
          <p className="p-acceptance__source">
            {t("intent.acceptance.notVerifiedSource")} · {t("intent.acceptance.specSource")}
          </p>
        ) : null}
        {view.source === "none" ? (
          <EmptyState
            title={t("intent.acceptance.empty")}
            description={t("intent.spec.notReadyHint")}
          />
        ) : (
          <ul className="p-acceptance__rows">
            {view.rows.map((row) => (
              <li key={row.acId} className="p-acceptance__row">
                <span className="p-intent-acceptance-row__time" data-cell>
                  {t("intent.acceptance.noTime")}
                </span>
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
                {row.probe === null ? null : <span className="muted">{row.probe}</span>}
                <span data-cell>
                  <AcceptanceRowBadge status={row.status} />
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      )}

      <section className="p-intent-block" aria-labelledby="acceptance-gates-title">
        <h2 id="acceptance-gates-title" className="p-intent-block__title">
          {t("intent.acceptance.gatesTitle")}
        </h2>
        {data.gates.length === 0 ? (
          <p className="muted">{t("intent.evidence.gatesEmpty")}</p>
        ) : (
          <ul className="p-acceptance__rows">
            {data.gates.map((gate) => (
              <li key={`${gate.criterion}-${String(gate.durationMs)}`} className="p-acceptance__row">
                <span className="p-intent-acceptance-row__time" data-cell>
                  {formatElapsedClock(gate.durationMs)}
                </span>
                <code className="p-acceptance__text" data-cell>
                  {gate.criterion}
                </code>
                <span className="muted">
                  {gate.exitCode === undefined
                    ? t("intent.acceptance.noTime")
                    : `${t("intent.acceptance.exitCode")}: ${String(gate.exitCode)}`}
                </span>
                <span data-cell>
                  <StatusBadge
                    label={t(`intent.evidence.gateStatuses.${gate.status}`)}
                    tone={gateTone(gate.status)}
                  />
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="p-intent-block" aria-labelledby="acceptance-verdicts-title">
        <h2 id="acceptance-verdicts-title" className="p-intent-block__title">
          {t("intent.acceptance.verdictsTitle")}
        </h2>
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

      {findings.isError ? (
        <section className="p-intent-block" aria-labelledby="acceptance-findings-error">
          <h2 id="acceptance-findings-error" className="p-intent-block__title">
            {t("intent.findings.title")}
          </h2>
          <p className="field__error" role="alert">
            {apiErrorMessage(findings.error)}
          </p>
          <Button
            variant="secondary"
            onClick={() => {
              void findings.refetch()
            }}
          >
            {t("intent.overview.retry")}
          </Button>
        </section>
      ) : null}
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
                <span className="badge">
                  {t(`intent.critic.findingStatuses.${finding.status}`)}
                </span>
              </li>
            ))}
          </ul>
        </Disclosure>
      )}

      <section className="p-intent-block" aria-labelledby="acceptance-spec-title">
        <h2 id="acceptance-spec-title" className="p-intent-block__title">
          {t("intent.acceptance.specTitle")}
        </h2>
        {spec.isPending ? <p role="status">{t("common.loading")}</p> : null}
        {spec.isError ? (
          <p className="field__error" role="alert">
            {apiErrorMessage(spec.error)}
          </p>
        ) : null}
        {spec.data === undefined ? null : (
          <>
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
            <Disclosure title={t("intent.spec.bodyTitle")}>
              <pre className="spec-body">{spec.data.spec.bodyMd}</pre>
            </Disclosure>
          </>
        )}
      </section>

      <section className="p-intent-block" aria-labelledby="acceptance-result-title">
        <h2 id="acceptance-result-title" className="p-intent-block__title">
          {t("intent.acceptance.resultTitle")}
        </h2>
        <p className="p-acceptance__consequence">{t("intent.acceptance.consequence")}</p>
        {awaiting && manage && !findings.isError ? (
          <Button variant="primary" loading={accept.isPending} onClick={() => accept.mutate()}>
            {t("intent.actions.accept")}
          </Button>
        ) : null}
        {awaiting && !manage ? (
          <p className="hint">{t("intent.acceptance.acceptOnlyOwner")}</p>
        ) : null}
        {accept.isError ? (
          <p className="field__error" role="alert">
            {apiErrorMessage(accept.error)}
          </p>
        ) : null}
      </section>

      <Disclosure title={t("intent.acceptance.metricsTitle")}>
        <dl className="facts">
          <dt>{t("intent.evidence.duration")}</dt>
          <dd>
            {metrics.durationMs === null
              ? t("common.notAvailable")
              : formatDuration(metrics.durationMs, locale)}
          </dd>
          <dt>{t("intent.evidence.humanWait")}</dt>
          <dd>{formatDuration(metrics.humanWaitMs, locale)}</dd>
          <dt>{t("intent.evidence.attempts")}</dt>
          <dd>{metrics.attempts}</dd>
          <dt>{t("intent.evidence.inputTokens")}</dt>
          <dd>{formatNumber(metrics.inputTokens, locale)}</dd>
          <dt>{t("intent.evidence.outputTokens")}</dt>
          <dd>{formatNumber(metrics.outputTokens, locale)}</dd>
          <dt>{t("intent.evidence.gatesSummary")}</dt>
          <dd>
            {t("intent.evidence.gatesCounts", {
              pass: metrics.gates.pass,
              fail: metrics.gates.fail,
              skipped: metrics.gates.skipped,
            })}
          </dd>
        </dl>
      </Disclosure>
    </div>
  )
}
