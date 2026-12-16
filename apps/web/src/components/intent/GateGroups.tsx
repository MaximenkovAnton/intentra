import { useTranslation } from "react-i18next"
import type { GateStatus } from "../../api/types"
import { formatElapsedClock } from "../../i18n/time"
import { StatusBadge } from "../StatusBadge"
import { gateTone } from "../../ui/status"

export type GateGroupView = {
  projectId: string | null
  label: string
  gates: readonly GateStatus[]
}

export type GateGroupsProps = {
  groups: readonly GateGroupView[]
  fallback: readonly GateStatus[]
  fallbackLabel: string
  emptyLabel: string
  idPrefix: string
}

export const GateGroups = ({
  groups,
  fallback,
  fallbackLabel,
  emptyLabel,
  idPrefix,
}: GateGroupsProps) => {
  const { t } = useTranslation()

  const renderGates = (gates: readonly GateStatus[]) => (
    <ul className="p-acceptance__rows">
      {gates.map((gate, index) => (
        <li
          key={`${gate.criterion}-${String(gate.durationMs)}-${String(index)}`}
          className="p-acceptance__row"
        >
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
  )

  if (groups.length === 0 && fallback.length === 0) {
    return <p className="muted">{emptyLabel}</p>
  }

  return (
    <>
      {groups.map((group) => {
        const key = group.projectId ?? "unassigned"
        const passed = group.gates.filter((gate) => gate.status === "pass").length
        return (
          <section
            key={key}
            className="p-acceptance__group"
            aria-labelledby={`${idPrefix}-${key}`}
          >
            <div className="p-acceptance__header">
              <h5 className="p-intent-block__subtitle" id={`${idPrefix}-${key}`}>
                {group.label}
              </h5>
              <span className="muted">
                {t("intentScreen.checks.count", { passed, total: group.gates.length })}
              </span>
            </div>
            {renderGates(group.gates)}
          </section>
        )
      })}
      {fallback.length === 0 ? null : (
        <section className="p-acceptance__group" aria-labelledby={`${idPrefix}-fallback`}>
          <div className="p-acceptance__header">
            <h5 className="p-intent-block__subtitle" id={`${idPrefix}-fallback`}>
              {fallbackLabel}
            </h5>
            <span className="muted">
              {t("intentScreen.checks.count", {
                passed: fallback.filter((gate) => gate.status === "pass").length,
                total: fallback.length,
              })}
            </span>
          </div>
          {renderGates(fallback)}
        </section>
      )}
    </>
  )
}
