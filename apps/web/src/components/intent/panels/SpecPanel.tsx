import { Fragment } from "react"
import { useTranslation } from "react-i18next"
import { useApiErrorMessage } from "../../../api/errorMessages"
import { useEvidence, useFindings, useSpec } from "../../../api/queries"
import { useSpecVersions } from "../../../api/readModels"
import type { Finding, SpecBundle, Verdict } from "../../../api/types"
import { StatusBadge } from "../../StatusBadge"
import { Disclosure } from "../Disclosure"
import { CodeChip } from "../../../ui/primitives/CodeChip"
import { findingTone } from "../../../ui/status"
import { AcceptanceRowBadge } from "../AcceptanceRowBadge"
import { acceptanceView } from "../../../pages/intentWorkspace"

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

export const SpecPanel = ({ intentId }: { intentId: string }) => {
  const { t } = useTranslation()
  const spec = useSpec(intentId)
  const versions = useSpecVersions(intentId)
  const evidence = useEvidence(intentId)
  const findings = useFindings(intentId)
  const apiErrorMessage = useApiErrorMessage()

  const rows = acceptanceView(evidence.data, spec.data).rows
  const specFindings = evidence.data?.findings ?? findings.data?.items ?? []
  const verdicts = evidence.data?.verdicts ?? []
  const decisions = evidence.data?.decisions ?? []

  return (
    <div className="p-intent-panel">
      <section className="p-intent-block" aria-labelledby="spec-panel-body">
        <h4 className="p-intent-block__subtitle" id="spec-panel-body">
          {t("intent.spec.bodyTitle")}
        </h4>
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
            <pre className="spec-body">{spec.data.spec.bodyMd}</pre>
          </>
        )}
      </section>
      <section className="p-intent-block" aria-labelledby="spec-panel-criteria">
        <h4 className="p-intent-block__subtitle" id="spec-panel-criteria">
          {t("intent.acceptance.dodTitle")}
        </h4>
        {rows.length === 0 ? (
          <p className="muted">{t("intent.spec.notReady")}</p>
        ) : (
          <ul className="p-acceptance__rows">
            {rows.map((row) => (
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
        )}
      </section>
      <section id="spec-check" className="p-intent-block" aria-labelledby="spec-panel-check">
        <h4 className="p-intent-block__subtitle" id="spec-panel-check">
          {t("intent.spec.checkTitle")}
        </h4>
        {specFindings.length === 0 ? (
          <p className="muted">{t("intent.findings.empty")}</p>
        ) : (
          <ul className="p-acceptance__rows">
            {specFindings.map((finding) => (
              <li key={finding.id} className="p-acceptance__row">
                <span className="p-acceptance__text">
                  {finding.requirement} <span className="muted">{finding.role}</span>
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
        )}
        {verdicts.length === 0 ? null : (
          <ul className="p-acceptance__rows">
            {verdicts.map((verdict) => (
              <li key={verdict.id} className="p-acceptance__row">
                <span className="p-acceptance__text">{verdict.role}</span>
                <StatusBadge
                  label={t(`intent.critic.decisions.${verdict.decision}`)}
                  tone={VERDICT_TONE[verdict.decision]}
                />
                <span className="muted">
                  {t("intent.acceptance.round", { round: verdict.round })}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      {decisions.length === 0 ? null : (
        <Disclosure title={t("intent.context.decisions")}>
          <dl className="facts">
            {decisions.map((decision) => (
              <Fragment key={decision.id}>
                <dt>{decision.question}</dt>
                <dd>{decision.answer}</dd>
              </Fragment>
            ))}
          </dl>
        </Disclosure>
      )}
      {versions.data === undefined || versions.data.items.length === 0 ? null : (
        <Disclosure title={t("intent.spec.versionsTitle")}>
          <ul className="list">
            {versions.data.items.map((version) => (
              <li key={version.id} className="list__item">
                <span>v{version.version}</span>
                <StatusBadge
                  label={t(`intent.spec.statuses.${version.status}`)}
                  tone={SPEC_TONE[version.status]}
                />
                <span className="muted">{version.createdAt}</span>
              </li>
            ))}
          </ul>
        </Disclosure>
      )}
    </div>
  )
}
