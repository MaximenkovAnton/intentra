import { Fragment } from "react"
import { useTranslation } from "react-i18next"
import type { ProjectRef } from "@intentra/contracts"
import { useApiErrorMessage } from "../../../api/errorMessages"
import { useEvidence, useFindings, usePlan, useSpec } from "../../../api/queries"
import { useSpecVersions } from "../../../api/readModels"
import type { Finding, SpecBundle, Verdict } from "../../../api/types"
import { StatusBadge } from "../../StatusBadge"
import { Disclosure } from "../Disclosure"
import { CodeChip } from "../../../ui/primitives/CodeChip"
import { findingTone } from "../../../ui/status"
import { AcceptanceRowBadge } from "../AcceptanceRowBadge"
import { acceptanceView } from "../../../pages/intentWorkspace"
import { criteriaGroups, projectKeyOf } from "../../../pages/intentScreen"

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

const DOD_TONE: Record<SpecBundle["dodRows"][number]["status"], "neutral" | "success" | "danger"> = {
  pending: "neutral",
  pass: "success",
  fail: "danger",
}

const SEVERITY_KEY: Record<Finding["severity"], string> = {
  blocking: "intent.findings.severityBlocking",
  nit: "intent.findings.severityNit",
}

export type SpecPanelProps = {
  intentId: string
  projects: readonly ProjectRef[]
  anchorProjectId: string | null
}

export const SpecPanel = ({ intentId, projects, anchorProjectId }: SpecPanelProps) => {
  const { t } = useTranslation()
  const spec = useSpec(intentId)
  const versions = useSpecVersions(intentId)
  const evidence = useEvidence(intentId)
  const findings = useFindings(intentId)
  const plan = usePlan(intentId)
  const apiErrorMessage = useApiErrorMessage()

  const rows = acceptanceView(evidence.data, spec.data).rows
  const planTasks = plan.data?.tasks ?? []
  const groups = criteriaGroups(rows, planTasks, anchorProjectId)
  const requirementsById = new Map(
    (spec.data?.requirements ?? []).map((requirement) => [requirement.id, requirement]),
  )
  const dodRows = spec.data?.dodRows ?? []
  const specFindings = evidence.data?.findings ?? findings.data?.items ?? []
  const verdicts = evidence.data?.verdicts ?? []
  const decisions = evidence.data?.decisions ?? []

  const projectLabel = (projectId: string | null, projectKey: string | null): string => {
    if (projectId === null) return t("intentScreen.unassigned")
    return projectKey ?? (projectKeyOf(projects, projectId) || t("intentScreen.unassigned"))
  }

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
          groups.map((group) => {
            const met = group.rows.filter(
              (row) => row.status === "passed" || row.status === "waived",
            ).length
            const label = projectLabel(group.projectId, group.projectKey)
            return (
              <section
                key={group.projectId ?? "unassigned"}
                className="p-acceptance__group"
                aria-labelledby={`spec-criteria-${group.projectId ?? "unassigned"}`}
              >
                <div className="p-acceptance__header">
                  <h5
                    className="p-intent-block__subtitle"
                    id={`spec-criteria-${group.projectId ?? "unassigned"}`}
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
      <section className="p-intent-block" aria-labelledby="spec-panel-ready">
        <h4 className="p-intent-block__subtitle" id="spec-panel-ready">
          {t("intent.spec.readyTitle")}
        </h4>
        {dodRows.length === 0 ? (
          <p className="muted">{t("intent.spec.dodEmpty")}</p>
        ) : (
          <ul className="p-acceptance__rows">
            {dodRows.map((row) => {
              const requirement = requirementsById.get(row.requirementId)
              return (
                <li key={row.id} className="p-acceptance__row">
                  <code data-cell>{requirement?.acId ?? row.requirementId}</code>
                  <span className="p-acceptance__text" data-cell>
                    {requirement?.text ?? ""}
                  </span>
                  {row.testRef === null ? null : (
                    <CodeChip
                      value={row.testRef}
                      copyLabel={t("common.copy")}
                      copiedLabel={t("common.copied")}
                    />
                  )}
                  {row.probe === null ? null : (
                    <span className="muted" data-cell>
                      {row.probe}
                    </span>
                  )}
                  <span data-cell>
                    <StatusBadge
                      label={t(`intent.spec.dodStatuses.${row.status}`)}
                      tone={DOD_TONE[row.status]}
                    />
                  </span>
                </li>
              )
            })}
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
