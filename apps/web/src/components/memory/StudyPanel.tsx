import { useTranslation } from "react-i18next"
import { useApiErrorMessage } from "../../api/errorMessages"
import { useRefreshStudy, useStudyOverview } from "../../api/queries"
import type { StudyOverview } from "../../api/types"
import { canEdit } from "../../auth/permissions"
import type { ProjectAccess } from "../../auth/permissions"
import { Banner } from "../../ui/primitives/Banner"
import { Button } from "../../ui/primitives/Button"
import { Skeleton } from "../../ui/primitives/Skeleton"

export type StudyPanelProps = {
  projectKey: string
  role: ProjectAccess | null
}

const studyStateKeys = {
  none: "memory.study.states.none",
  waiting_runner: "memory.study.states.waiting_runner",
  researching: "memory.study.states.researching",
  reviewing: "memory.study.states.reviewing",
  awaiting_acceptance: "memory.study.states.awaiting_acceptance",
  accepted: "memory.study.states.accepted",
  rejected: "memory.study.states.rejected",
  failed: "memory.study.states.failed",
} as const satisfies Record<StudyOverview["run"]["state"], string>

const studyBlockerKeys = {
  no_runner: "memory.study.reasons.no_runner",
  no_source: "memory.study.reasons.no_source",
  study_running: "memory.study.reasons.study_running",
} as const satisfies Record<StudyOverview["refreshBlockedBy"][number], string>

export const StudyPanel = ({ projectKey, role }: StudyPanelProps) => {
  const { t } = useTranslation()
  const apiErrorMessage = useApiErrorMessage()
  const study = useStudyOverview(projectKey)
  const refresh = useRefreshStudy(projectKey)
  const overview = study.data
  const run = overview?.run
  const editable = canEdit(role)
  const showBlocked =
    editable &&
    overview !== undefined &&
    !overview.canRefresh &&
    overview.refreshBlockedBy.length > 0

  return (
    <section className="p-memory-study" aria-labelledby="memory-study-title">
      <header className="p-memory__section-header">
        <h2 id="memory-study-title" className="p-memory__section-title">
          {t("memory.study.title")}
        </h2>
        {editable ? (
          <Button
            variant="secondary"
            loading={refresh.isPending}
            disabled={overview === undefined || !overview.canRefresh || refresh.isPending}
            onClick={() => refresh.mutate()}
          >
            {t("memory.study.refresh")}
          </Button>
        ) : null}
      </header>
      {study.isPending ? (
        <div role="status" className="p-memory__loading">
          <span className="p-memory__muted">{t("memory.study.loading")}</span>
          <Skeleton lines={2} />
        </div>
      ) : null}
      {study.isError ? (
        <div className="p-memory__error" role="alert">
          <p>{t("memory.study.loadError")}</p>
          <Button variant="secondary" onClick={() => void study.refetch()}>
            {t("memory.study.retry")}
          </Button>
        </div>
      ) : null}
      {run !== undefined ? (
        <>
          <p className="p-memory__muted" role="status">
            {t(studyStateKeys[run.state])}
          </p>
          {run.stage !== null ? (
            <p className="p-memory__muted">
              {t("memory.study.stage", {
                stage: t(`intent.rail.nodes.${run.stage.kind}`),
                status: t(`intent.build.stageStatuses.${run.stage.status}`),
              })}
            </p>
          ) : null}
          {run.state === "failed" && run.reason !== null ? (
            <p className="p-memory__hint" role="alert">
              {t("memory.study.failedReason", { reason: run.reason })}
            </p>
          ) : null}
        </>
      ) : null}
      {showBlocked && overview !== undefined ? (
        <div className="p-memory-study__blocked">
          <p id="memory-study-blocked-title" className="p-memory__hint">
            {t("memory.study.blocked")}
          </p>
          <ul
            className="p-memory-study__reasons"
            role="list"
            aria-labelledby="memory-study-blocked-title"
          >
            {overview.refreshBlockedBy.map((reason) => (
              <li key={reason}>{t(studyBlockerKeys[reason])}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {refresh.isError ? (
        <Banner severity="actionError">{apiErrorMessage(refresh.error)}</Banner>
      ) : null}
    </section>
  )
}
