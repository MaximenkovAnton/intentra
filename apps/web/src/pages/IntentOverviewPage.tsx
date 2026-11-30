import { Link } from "@tanstack/react-router"
import { useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import { useApiErrorMessage } from "../api/errorMessages"
import { useEvidence, useIntent, useSpec } from "../api/queries"
import { useIntentOverview, useMeContext } from "../api/readModels"
import type { Escalation } from "../api/types"
import { canEdit, canManage } from "../auth/permissions"
import { AcceptanceCard } from "../components/intent/AcceptanceCard"
import { EscalationAnswerSheet, EscalationCard } from "../components/intent/EscalationCard"
import { FrontOfficePanel } from "../components/intent/FrontOfficePanel"
import { IntentMemoryBlock } from "../components/memory/IntentMemoryBlock"
import { StatusBadge } from "../components/StatusBadge"
import { formatDateTime } from "../i18n/format"
import { formatElapsedClock } from "../i18n/time"
import { Button } from "../ui/primitives/Button"
import { Skeleton } from "../ui/primitives/Skeleton"
import { railNodes, railPosition, StageRail } from "../ui/primitives/StageRail"
import type { RailNode, StageKind } from "../ui/primitives/StageRail"
import { readDiffSummary } from "../api/results"
import { currentRailKind, nextRailKind, projectRole, stageTabPath } from "./intentWorkspace"

type StageTabTo =
  | "/intents/$id/spec"
  | "/intents/$id/critic"
  | "/intents/$id/plan"
  | "/intents/$id/build"
  | "/intents/$id/evidence"

const stageTabTo = (kind: StageKind): StageTabTo => {
  switch (stageTabPath(kind)) {
    case "spec":
      return "/intents/$id/spec"
    case "critic":
      return "/intents/$id/critic"
    case "plan":
      return "/intents/$id/plan"
    case "build":
      return "/intents/$id/build"
    default:
      return "/intents/$id/evidence"
  }
}

const railLabelKind = (kind: StageKind): RailNode => (kind === "verify" ? "review" : kind)

const PendingBlock = () => (
  <div role="status" aria-busy="true">
    <Skeleton lines={3} />
  </div>
)

const ErrorBlock = ({ error, onRetry }: { error: unknown; onRetry: () => void }) => {
  const { t } = useTranslation()
  const apiErrorMessage = useApiErrorMessage()
  return (
    <div className="p-intent-block__error">
      <p role="alert">{apiErrorMessage(error)}</p>
      <Button variant="ghost" size="sm" onClick={onRetry}>
        {t("intent.overview.retry")}
      </Button>
    </div>
  )
}

export const IntentOverviewPage = ({ intentId }: { intentId: string }) => {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? "ru"
  const detail = useIntent(intentId)
  const overview = useIntentOverview(intentId)
  const spec = useSpec(intentId)
  const evidence = useEvidence(intentId)
  const context = useMeContext()
  const [answerTarget, setAnswerTarget] = useState<Escalation | null>(null)
  const [answeredIds, setAnsweredIds] = useState<readonly string[]>([])

  const projectId = detail.data?.intent.projectId
  const role = projectRole(context.data, projectId)
  const canWrite = canEdit(role)
  const projectKey =
    overview.data?.project.key ??
    context.data?.projects.find((project) => project.id === projectId)?.key ??
    null

  const startedAt = overview.data?.activeJob?.startedAt ?? null
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (startedAt === null) return
    const interval = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(interval)
  }, [startedAt])

  const labels = Object.fromEntries(
    railNodes.map((node) => [node, t(`intent.rail.nodes.${node}`)]),
  ) as Record<RailNode, string>

  const labelFor = (kind: StageKind): string => t(`intent.rail.nodes.${railLabelKind(kind)}`)

  const escalations = detail.data?.openEscalations ?? []
  const firstEscalation = escalations.find((escalation) => !answeredIds.includes(escalation.id))
  const currentKind = overview.data === undefined ? null : currentRailKind(overview.data)
  const nextKind = overview.data === undefined ? null : nextRailKind(overview.data)
  const elapsed = startedAt === null ? null : Math.max(0, now - Date.parse(startedAt))

  const fileEntries = (evidence.data?.jobs ?? []).flatMap((job) => {
    const summary = readDiffSummary(job.result)
    return summary === null
      ? []
      : summary.entries.map((entry) => ({ jobId: job.id, entry }))
  })

  return (
    <div className="p-intent-overview">
      <div className="p-intent-overview__main">
        <p className="p-intent-statement">
          {detail.data === undefined ? detail.isError ? null : <Skeleton lines={1} /> : detail.data.intent.statement}
        </p>

        <section className="p-intent-block" aria-labelledby="intent-rail-title">
          <h2 id="intent-rail-title" className="p-intent-block__title">
            {t("intent.tabs.overview")}
          </h2>
          {overview.isPending ? <PendingBlock /> : null}
          {overview.isError ? (
            <ErrorBlock error={overview.error} onRetry={() => void overview.refetch()} />
          ) : null}
          {overview.data !== undefined && currentKind !== null ? (
            <StageRail
              labels={labels}
              current={currentKind}
              progressLabel={t("intent.stageProgress")}
              valueText={t("intent.rail.valueText", {
                position: railPosition(currentKind),
                label: labelFor(currentKind),
              })}
              nodeLink={(node) => (
                <Link
                  to={stageTabTo(node)}
                  params={{ id: intentId }}
                  className="p-stagerail__link"
                >
                  {labels[node]}
                </Link>
              )}
            />
          ) : null}
        </section>

        <section className="p-intent-block" aria-labelledby="intent-now-title">
          <h2 id="intent-now-title" className="p-intent-block__title">
            {t("intent.overview.nowTitle")}
          </h2>
          {overview.isPending ? <PendingBlock /> : null}
          {overview.isError ? (
            <ErrorBlock error={overview.error} onRetry={() => void overview.refetch()} />
          ) : null}
          {overview.data !== undefined ? (
            overview.data.activeJob === null ? (
              <p className="muted">{t("intent.overview.nowIdle")}</p>
            ) : (
              <div className="p-intent-now">
                <span className="p-intent-now__stage">
                  {overview.data.activeJob.stage === null
                    ? t("intent.overview.nowTitle")
                    : labelFor(overview.data.activeJob.stage)}
                </span>
                {elapsed === null ? null : (
                  <span className="p-intent-now__clock">{formatElapsedClock(elapsed)}</span>
                )}
                {overview.data.lastEvent === null ? null : (
                  <span className="muted">
                    {t("intent.overview.lastEvent", {
                      time: formatDateTime(overview.data.lastEvent.at, locale),
                    })}
                  </span>
                )}
                <Link
                  className="p-intent-block__link"
                  to="/intents/$id/build"
                  params={{ id: intentId }}
                >
                  {t("intent.overview.detailsLink")}
                </Link>
              </div>
            )
          ) : null}
        </section>

        <section className="p-intent-block" aria-labelledby="intent-requires-title">
          <h2 id="intent-requires-title" className="p-intent-block__title">
            {t("intent.overview.requiresYouTitle")}
          </h2>
          {detail.isPending ? <PendingBlock /> : null}
          {detail.isError ? (
            <ErrorBlock error={detail.error} onRetry={() => void detail.refetch()} />
          ) : null}
          {detail.data !== undefined ? (
            escalations.length === 0 ? (
              <p className="muted">{t("intent.overview.requiresYouEmpty")}</p>
            ) : (
              <div className="p-intent-escalations">
                {escalations.map((escalation) => (
                  <EscalationCard
                    key={escalation.id}
                    escalation={escalation}
                    answered={answeredIds.includes(escalation.id)}
                    canAnswer={canWrite}
                    onAnswer={setAnswerTarget}
                  />
                ))}
              </div>
            )
          ) : null}
        </section>

        <section className="p-intent-block" aria-labelledby="intent-spec-summary-title">
          <h2 id="intent-spec-summary-title" className="p-intent-block__title">
            {t("intent.overview.specTitle")}
          </h2>
          {spec.isPending ? <PendingBlock /> : null}
          {spec.isError ? (
            <ErrorBlock error={spec.error} onRetry={() => void spec.refetch()} />
          ) : null}
          {spec.data !== undefined ? (
            spec.data.requirements.length === 0 ? (
              <p className="muted">{t("intent.overview.specEmpty")}</p>
            ) : (
              <div className="p-intent-spec-summary">
                <StatusBadge
                  label={t(`intent.spec.statuses.${spec.data.spec.status}`)}
                  tone={spec.data.spec.status === "approved" ? "success" : "warning"}
                />
                <span className="muted">
                  v{spec.data.spec.version} · {t("intent.spec.acTitle")}:{" "}
                  {spec.data.requirements.length} · {t("intent.spec.dodTitle")}:{" "}
                  {spec.data.dodRows.length}
                </span>
                <Link
                  className="p-intent-block__link"
                  to="/intents/$id/spec"
                  params={{ id: intentId }}
                >
                  {t("intent.tabs.spec")}
                </Link>
              </div>
            )
          ) : null}
        </section>

        <section className="p-intent-block" aria-labelledby="intent-memory-title">
          <h2 id="intent-memory-title" className="p-intent-block__title">
            {t("intent.overview.memoryTitle")}
          </h2>
          <IntentMemoryBlock intentId={intentId} />
        </section>

        <section className="p-intent-block" aria-labelledby="intent-files-title">
          <h2 id="intent-files-title" className="p-intent-block__title">
            {t("intent.overview.filesTitle")}
          </h2>
          {evidence.isPending ? <PendingBlock /> : null}
          {evidence.isError ? (
            <ErrorBlock error={evidence.error} onRetry={() => void evidence.refetch()} />
          ) : null}
          {evidence.data !== undefined ? (
            fileEntries.length === 0 ? (
              <p className="muted">{t("intent.overview.filesEmpty")}</p>
            ) : (
              <>
                <ul className="p-intent-files">
                  {fileEntries.map(({ jobId, entry }) => (
                    <li key={`${jobId}-${entry.path}`} className="p-intent-file">
                      <code>{entry.path}</code>
                      <span className="p-intent-file__add">+{entry.additions}</span>
                      <span className="p-intent-file__del">−{entry.deletions}</span>
                    </li>
                  ))}
                </ul>
                <p className="hint">{t("intent.build.diffPrivacy")}</p>
              </>
            )
          ) : null}
        </section>

        <AcceptanceCard
          intentId={intentId}
          evidence={evidence.data}
          bundle={spec.data}
          canAccept={
            canManage(role) && detail.data?.intent.status === "awaiting_acceptance"
          }
        />

        <section className="p-intent-block" aria-labelledby="intent-next-title">
          <h2 id="intent-next-title" className="p-intent-block__title">
            {t("intent.overview.nextTitle")}
          </h2>
          {overview.isPending ? <PendingBlock /> : null}
          {overview.isError ? (
            <ErrorBlock error={overview.error} onRetry={() => void overview.refetch()} />
          ) : null}
          {overview.data !== undefined ? (
            nextKind === null ? (
              <p className="muted">{t("intent.overview.nextEmpty")}</p>
            ) : (
              <Link
                className="p-intent-block__link"
                to={stageTabTo(nextKind)}
                params={{ id: intentId }}
              >
                {t("intent.overview.nextLabel", { label: labelFor(nextKind) })}
              </Link>
            )
          ) : null}
        </section>
      </div>

      <aside className="p-intent-overview__rail" aria-label={t("intent.overview.openOffice")}>
        <FrontOfficePanel intentId={intentId} variant="preview" canWrite={canWrite} />
      </aside>

      <div className="p-intent-sticky">
        <Link
          className="p-intent-sticky__back"
          to="/intents"
          search={projectKey === null ? {} : { project: projectKey }}
        >
          {t("intent.overview.back")}
        </Link>
        {firstEscalation !== undefined && canWrite ? (
          <Button variant="primary" onClick={() => setAnswerTarget(firstEscalation)}>
            {t("intent.sticky.answer")}
          </Button>
        ) : (
          <Link
            className="p-button p-button--secondary p-button--md"
            to="/intents/$id/evidence"
            params={{ id: intentId }}
          >
            {t("intent.sticky.details")}
          </Link>
        )}
      </div>

      {answerTarget === null ? null : (
        <EscalationAnswerSheet
          intentId={intentId}
          escalation={answerTarget}
          open
          onOpenChange={(open) => {
            if (!open) setAnswerTarget(null)
          }}
          onAnswered={(escalationId) =>
            setAnsweredIds((current) => [...current, escalationId])
          }
        />
      )}
    </div>
  )
}
