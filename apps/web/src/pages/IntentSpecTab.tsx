import { useState } from "react"
import { useTranslation } from "react-i18next"
import { useApiErrorMessage } from "../api/errorMessages"
import { isNotFoundError } from "../api/errors"
import { useEvidence, useSpec } from "../api/queries"
import { useSpecVersions } from "../api/readModels"
import type { DodRow, Requirement } from "../api/types"
import { StatusBadge } from "../components/StatusBadge"
import { AcceptanceRowBadge } from "../components/intent/AcceptanceRowBadge"
import { Select } from "../ui/primitives/Field"
import { Skeleton } from "../ui/primitives/Skeleton"
import { acceptanceView, selectedSpecVersion } from "./intentWorkspace"

const SPEC_STATUS_TONE = {
  draft: "neutral",
  in_review: "warning",
  approved: "success",
  superseded: "danger",
} as const

const DodRows = ({ requirement, rows }: { requirement: Requirement; rows: readonly DodRow[] }) => {
  const { t } = useTranslation()
  const own = rows.filter((row) => row.requirementId === requirement.id)
  if (own.length === 0) return <p className="muted">{t("intent.spec.dodEmpty")}</p>
  return (
    <ul className="list list--plain">
      {own.map((row) => (
        <li key={row.id}>
          <span className="badge">{t(`intent.spec.dodStatuses.${row.status}`)}</span>{" "}
          {row.testRef === null ? null : <code>{row.testRef}</code>}
          {row.probe === null ? null : <span className="muted"> · {row.probe}</span>}
        </li>
      ))}
    </ul>
  )
}

export const IntentSpecTab = ({ intentId }: { intentId: string }) => {
  const { t, i18n } = useTranslation()
  const spec = useSpec(intentId)
  const evidence = useEvidence(intentId)
  const versions = useSpecVersions(intentId)
  const apiErrorMessage = useApiErrorMessage()
  const [selectedVersion, setSelectedVersion] = useState<number | null>(null)
  const locale = i18n.resolvedLanguage ?? "ru"

  if (spec.isPending) return <p role="status">{t("common.loading")}</p>
  if (spec.isError) {
    return isNotFoundError(spec.error) ? (
      <div className="notice">
        <p>{t("intent.spec.notReady")}</p>
        <p className="hint">{t("intent.spec.notReadyHint")}</p>
      </div>
    ) : (
      <p className="field__error" role="alert">
        {apiErrorMessage(spec.error)}
      </p>
    )
  }

  const bundle = spec.data
  const versionItems = versions.data?.items ?? []
  const selected = selectedSpecVersion(versionItems, selectedVersion)
  const latest = selectedSpecVersion(versionItems, null)
  const view = acceptanceView(evidence.data, bundle)

  return (
    <div className="p-intent-tab">
      <section className="p-intent-block" aria-labelledby="spec-meta-title">
        <h2 id="spec-meta-title" className="p-intent-block__title">
          {t("intent.spec.title")}
        </h2>
        {versionItems.length === 0 ? null : (
          <Select
            label={t("intent.spec.version")}
            value={String(selected?.version ?? bundle.spec.version)}
            onChange={(event) => setSelectedVersion(Number(event.target.value))}
          >
            {versionItems.map((version) => (
              <option key={version.id} value={version.version}>
                v{version.version}
              </option>
            ))}
          </Select>
        )}
        <dl className="facts">
          <dt>{t("intent.spec.version")}</dt>
          <dd>{selected?.version ?? bundle.spec.version}</dd>
          <dt>{t("intent.spec.status")}</dt>
          <dd>
            <StatusBadge
              label={t(`intent.spec.statuses.${selected?.status ?? bundle.spec.status}`)}
              tone={SPEC_STATUS_TONE[selected?.status ?? bundle.spec.status]}
            />
          </dd>
          <dt>{t("intent.spec.sha")}</dt>
          <dd>
            <code>{selected?.sha256 ?? bundle.spec.sha256}</code>
          </dd>
          {selected === null ? null : (
            <>
              <dt>{t("intent.spec.dodTitle")}</dt>
              <dd>
                {t("intent.spec.versionCounts", {
                  requirements: selected.requirements,
                  dodRows: selected.dodRows,
                })}
              </dd>
              <dt>{t("intent.spec.created")}</dt>
              <dd>{new Date(selected.createdAt).toLocaleString(locale)}</dd>
            </>
          )}
        </dl>
      </section>
      <section className="p-intent-block" aria-labelledby="spec-body-title">
        <h2 id="spec-body-title" className="p-intent-block__title">
          {latest === null
            ? t("intent.spec.bodyTitle")
            : t("intent.spec.latestBodyTitle", { version: latest.version })}
        </h2>
        {selected !== null && latest !== null && selected.version !== latest.version ? (
          <p className="hint">
            {t("intent.spec.selectedVersionHint", { version: selected.version })}
          </p>
        ) : null}
        <pre className="spec-body">{bundle.spec.bodyMd}</pre>
      </section>
      <section className="p-intent-block" aria-labelledby="spec-ac-title">
        <h2 id="spec-ac-title" className="p-intent-block__title">
          {t("intent.spec.acTitle")}
        </h2>
        {evidence.isPending ? (
          <div role="status" aria-busy="true">
            <Skeleton lines={3} />
          </div>
        ) : null}
        {evidence.isError ? (
          <p className="field__error" role="alert">
            {apiErrorMessage(evidence.error)}
          </p>
        ) : null}
        {view.source === "spec" ? (
          <p className="p-acceptance__source">
            <span>{t("intent.acceptance.notVerifiedSource")}</span> ·{" "}
            <span>{t("intent.acceptance.specSource")}</span>
          </p>
        ) : null}
        {view.rows.length === 0 ? (
          <p className="muted">{t("intent.spec.acEmpty")}</p>
        ) : (
          <div className="table-wrapper">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">{t("intent.spec.acId")}</th>
                  <th scope="col">{t("intent.spec.acText")}</th>
                  <th scope="col">{t("intent.spec.acStatus")}</th>
                  {view.source === "verified" ? (
                    <th scope="col">{t("intent.spec.dodTitle")}</th>
                  ) : null}
                </tr>
              </thead>
              <tbody>
                {view.rows.map((row) => {
                  const requirement = bundle.requirements.find(
                    (item) => item.id === row.requirementId,
                  )
                  return (
                    <tr key={row.acId}>
                      <td>
                        <code>{row.acId}</code>
                      </td>
                      <td>{row.text}</td>
                      <td>
                        <AcceptanceRowBadge status={row.status} />
                      </td>
                      {view.source === "verified" ? (
                        <td>
                          {requirement === undefined ? null : (
                            <DodRows requirement={requirement} rows={bundle.dodRows} />
                          )}
                        </td>
                      ) : null}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
