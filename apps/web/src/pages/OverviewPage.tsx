import { Link, useSearch } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"
import { useIntentList, useMeContext, useToday } from "../api/readModels"
import type { IntentStatus, IntentSummary } from "../api/types"
import { canEdit } from "../auth/permissions"
import { LiveStatusBanner, useOnline } from "../components/LiveStatusBanner"
import { useShellStream } from "../components/shell/ShellStreamContext"
import { IntentRow } from "../components/intent/IntentRow"
import { TodayEscalationCard } from "../components/TodayEscalationCard"
import { formatDuration } from "../i18n/format"
import { formatRelativeTime } from "../i18n/time"
import { Banner, Button, Card, EmptyState, Skeleton } from "../ui/primitives"
import { dotsFor, dotsLabel, groupIntents } from "./intentList"

const RESULT_LIMIT = 3

const WORK_STATUSES: readonly IntentStatus[] = ["building", "verifying"]

const isWork = (intent: IntentSummary): boolean => WORK_STATUSES.includes(intent.status)

const resultsOf = (intents: readonly IntentSummary[]): IntentSummary[] =>
  groupIntents(intents).done.slice(0, RESULT_LIMIT)

export const OverviewPage = () => {
  const { t, i18n } = useTranslation()
  const search = useSearch({ strict: false }) as { project?: string }
  const requested = search.project
  const today = useToday(requested ?? null)
  const me = useMeContext()
  const online = useOnline()
  const stream = useShellStream()
  const locale = i18n.resolvedLanguage ?? "ru"

  const payload = today.data
  const project = payload?.project ?? null
  const projectKey = project?.key ?? null
  const accepted = useIntentList(
    { project: projectKey ?? undefined, status: "accepted", limit: 50 },
    { enabled: projectKey !== null },
  )

  const role =
    projectKey === null
      ? null
      : (me.data?.projects.find((entry) => entry.key === projectKey)?.role ?? null)
  const editable = canEdit(role)

  const escalations = payload?.requiresYou.escalations ?? []
  const awaiting = payload?.requiresYou.awaitingAcceptance ?? []
  const attention = escalations.length + awaiting.length
  const work = (payload?.inMotion ?? []).filter(isWork)
  const runners = payload?.runners ?? []
  const runnersOnline = runners.filter((runner) => runner.status === "online").length
  const runnersActive = runners.filter(
    (runner) => runner.status === "online" && runner.activeJob !== null,
  ).length
  const runnersOffline = runners.filter((runner) => runner.status === "offline").length
  const runnersRevoked = runners.filter((runner) => runner.status === "revoked").length
  const results = accepted.data === undefined ? [] : resultsOf(accepted.data.items)
  const resultsError = accepted.isError && accepted.data === undefined

  const header = (
    <header className="p-screen__header">
      <div className="p-screen__heading">
        <p className="p-overview__eyebrow">{t("overview.eyebrow")}</p>
        <h1>{t("titles.overview")}</h1>
        <p className="p-screen__meta">{t("overview.subtitle")}</p>
        {project === null ? null : (
          <p className="p-screen__meta">{t("overview.scope", { project: project.name })}</p>
        )}
        {role !== null && !editable ? (
          <p className="p-screen__meta">{t("overview.readOnly")}</p>
        ) : null}
      </div>
      {project === null ? null : (
        <div className="p-screen__toolbar">
          <p className="p-screen__meta">
            {t("overview.updated", {
              time: formatDuration(Math.max(0, Date.now() - today.dataUpdatedAt), locale),
            })}
          </p>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              void today.refetch()
            }}
          >
            {t("overview.refresh")}
          </Button>
          <Link className="p-button p-button--ghost p-button--sm" to="/intents">
            {t("overview.allIntents")}
          </Link>
        </div>
      )}
    </header>
  )

  const statusBanner = (
    <>
      <LiveStatusBanner stream={stream} online={online} />
      {today.isError && today.data !== undefined ? (
        <Banner severity="warning">{t("common.staleData")}</Banner>
      ) : null}
    </>
  )

  if (payload === undefined) {
    return today.isError ? (
      <div className="p-screen">
        {statusBanner}
        {header}
        <Banner
          severity="actionError"
          action={
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                void today.refetch()
              }}
            >
              {t("overview.retry")}
            </Button>
          }
        >
          {t("overview.error")}
        </Banner>
      </div>
    ) : (
      <div className="p-screen" aria-busy="true">
        {statusBanner}
        {header}
        <Skeleton lines={3} />
      </div>
    )
  }

  if (project === null) {
    return (
      <div className="p-screen">
        {statusBanner}
        {header}
        <EmptyState
          title={t("overview.emptyTitle")}
          description={t("overview.emptyText")}
          action={
            <Link className="p-button p-button--primary p-button--md" to="/projects">
              {t("overview.emptyAction")}
            </Link>
          }
        />
      </div>
    )
  }

  return (
    <div className="p-screen">
      {statusBanner}
      {header}
      <div className="p-overview__grid">
        <div className="p-overview__column">
          <section className="p-screen__section" aria-labelledby="overview-attention">
            <div className="p-overview__section-head">
              <h2 id="overview-attention" className="p-screen__section-title">
                {t("overview.attention")}
              </h2>
              <span className="p-overview__count">{attention}</span>
            </div>
            {attention === 0 ? (
              <p className="p-screen__meta">{t("overview.attentionQuiet")}</p>
            ) : (
              <div className="p-screen__cards">
                {escalations.map((escalation) => (
                  <TodayEscalationCard
                    key={escalation.id}
                    escalation={escalation}
                    canAnswer={editable}
                    disabled={!online}
                  />
                ))}
                {awaiting.map((intent) => (
                  <Card
                    key={intent.id}
                    title={intent.title}
                    tint="warning"
                    footer={
                      <div className="p-screen__actions">
                        <Link
                          className="p-button p-button--secondary p-button--sm"
                          to="/intents/$id/acceptance"
                          params={{ id: intent.id }}
                        >
                          {t("overview.checkResult")}
                        </Link>
                        <Link
                          className="p-button p-button--ghost p-button--sm"
                          to="/intents/$id"
                          params={{ id: intent.id }}
                        >
                          {t("overview.openIntent")}
                        </Link>
                      </div>
                    }
                  >
                    <p className="p-screen__meta">
                      {t("overview.awaiting")} ·{" "}
                      {intent.project?.name ??
                        (intent.projects.length === 0
                          ? t("overview.noProjects")
                          : intent.projects.map((project) => project.key).join(", "))}
                    </p>
                  </Card>
                ))}
              </div>
            )}
          </section>
          <section className="p-screen__section" aria-labelledby="overview-work">
            <h2 id="overview-work" className="p-screen__section-title">
              {t("overview.work")}
            </h2>
            {work.length === 0 ? (
              <p className="p-screen__meta">{t("overview.workQuiet")}</p>
            ) : (
              <div className="p-screen__rows">
                {work.map((intent) => {
                  const states = dotsFor(intent)
                  return (
                    <IntentRow
                      key={intent.id}
                      title={intent.title}
                      href={`/intents/${intent.id}`}
                      states={states}
                      dotsLabel={dotsLabel(states, t)}
                    />
                  )
                })}
              </div>
            )}
          </section>
        </div>
        <aside className="p-overview__column" aria-label={t("overview.system")}>
          <section className="p-overview__panel" aria-labelledby="overview-system">
            <h2 id="overview-system" className="p-screen__section-title">
              {t("overview.system")}
            </h2>
            {runners.length === 0 ? (
              <p className="p-screen__meta">{t("overview.runners.empty")}</p>
            ) : (
              <dl className="p-overview__metrics">
                <div className="p-overview__metric">
                  <dt>{t("overview.runners.online")}</dt>
                  <dd>{runnersOnline}</dd>
                </div>
                <div className="p-overview__metric">
                  <dt>{t("overview.runners.active")}</dt>
                  <dd>{runnersActive}</dd>
                </div>
                <div className="p-overview__metric">
                  <dt>{t("overview.runners.offline")}</dt>
                  <dd>{runnersOffline}</dd>
                </div>
                <div className="p-overview__metric">
                  <dt>{t("overview.runners.revoked")}</dt>
                  <dd>{runnersRevoked}</dd>
                </div>
              </dl>
            )}
            <p className="p-screen__meta">{t("overview.runnersNote")}</p>
            <Link to="/runners">{t("nav.runners")}</Link>
          </section>
          <section className="p-overview__panel" aria-labelledby="overview-results">
            <div className="p-overview__section-head">
              <h2 id="overview-results" className="p-screen__section-title">
                {t("overview.results")}
              </h2>
              <Link
                to="/intents"
                search={{ status: "done", project: project.key }}
              >
                {t("overview.resultsAll")}
              </Link>
            </div>
            {resultsError ? (
              <Banner
                severity="actionError"
                action={
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      void accepted.refetch()
                    }}
                  >
                    {t("overview.retry")}
                  </Button>
                }
              >
                {t("overview.resultsError")}
              </Banner>
            ) : accepted.isPending ? (
              <Skeleton lines={RESULT_LIMIT} />
            ) : results.length === 0 ? (
              <p className="p-screen__meta">{t("overview.resultsQuiet")}</p>
            ) : (
              <ul className="p-overview__results">
                {results.map((intent) => {
                  const finishedAt = intent.acceptedAt ?? intent.createdAt
                  return (
                    <li key={intent.id} className="p-overview__result">
                      <Link
                        className="p-overview__result-title"
                        to="/intents/$id"
                        params={{ id: intent.id }}
                      >
                        {intent.title}
                      </Link>
                      <p className="p-screen__meta">
                        {t("overview.completed")} ·{" "}
                        <time dateTime={finishedAt}>
                          {formatRelativeTime(finishedAt, new Date(), locale)}
                        </time>
                      </p>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
        </aside>
      </div>
    </div>
  )
}
