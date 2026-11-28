import { Link, useSearch } from "@tanstack/react-router"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { useMeContext, useToday, useUnreadCount } from "../api/readModels"
import type { IntentSummary } from "../api/types"
import { canEdit } from "../auth/permissions"
import { LiveStatusBanner, useOnline } from "../components/LiveStatusBanner"
import { useIsCompact } from "../components/shell/useIsCompact"
import { useShellStream } from "../components/shell/ShellStreamContext"
import { TodayAcceptDialog } from "../components/TodayAcceptDialog"
import { TodayEscalationCard } from "../components/TodayEscalationCard"
import { formatDuration, formatNumber } from "../i18n/format"
import { NotificationIcon } from "../ui/icons"
import {
  Badge,
  Banner,
  Button,
  Card,
  EmptyState,
  ListRow,
  Skeleton,
  StatusDot,
  WeekPulse,
} from "../ui/primitives"
import { intentTone, runnerTone } from "../ui/status"

const hourInZone = (timezone: string | null): number => {
  try {
    const formatted = new Intl.DateTimeFormat("en-GB", {
      hour: "2-digit",
      hour12: false,
      timeZone: timezone ?? undefined,
    }).format(new Date())
    return Number(formatted) % 24
  } catch {
    return new Date().getHours()
  }
}

const greetingKey = (timezone: string | null): string => {
  const hour = hourInZone(timezone)
  if (hour >= 5 && hour < 12) return "today.greetingMorning"
  if (hour >= 12 && hour < 18) return "today.greetingDay"
  if (hour >= 18 && hour < 23) return "today.greetingEvening"
  return "today.greetingNight"
}

export const TodayPage = () => {
  const { t, i18n } = useTranslation()
  const search = useSearch({ strict: false }) as { project?: string }
  const project = search.project
  const today = useToday(project ?? null)
  const me = useMeContext()
  const online = useOnline()
  const stream = useShellStream()
  const compact = useIsCompact()
  const unread = useUnreadCount()
  const [accepting, setAccepting] = useState<IntentSummary | null>(null)
  const locale = i18n.resolvedLanguage ?? "ru"

  const data = today.data
  const user = me.data?.user
  const projectKey = data?.project?.key ?? project ?? null
  const role =
    me.data?.user.isAdmin === true
      ? "admin"
      : projectKey === null
        ? null
        : (me.data?.projects.find((entry) => entry.key === projectKey)?.role ?? null)
  const editable = canEdit(role)

  const statusBanner = (
    <>
      <LiveStatusBanner stream={stream} online={online} />
      {today.isError && today.data !== undefined ? (
        <Banner severity="warning">{t("common.staleData")}</Banner>
      ) : null}
    </>
  )

  const header = (
    <header className="p-screen__header">
      <div className="p-screen__heading">
        <h1>{t("today.title")}</h1>
        {user === undefined ? null : (
          <p className="p-screen__meta">{t(greetingKey(user.timezone), { name: user.name })}</p>
        )}
        {data === undefined || data.project === null ? null : (
          <p className="p-screen__meta">
            {t("today.summary", {
              waiting:
                data.requiresYou.escalations.length + data.requiresYou.awaitingAcceptance.length,
              moving: data.inMotion.length,
            })}
          </p>
        )}
        {role !== null && !editable ? (
          <p className="p-screen__meta">{t("today.readOnly")}</p>
        ) : null}
      </div>
      {compact ? (
        <div className="p-screen__actions">
          <Link
            className="p-button p-button--secondary p-button--sm"
            to="/notifications"
            aria-label={t("notifications.title")}
          >
            <NotificationIcon />
            <span>{t("notifications.title")}</span>
            {unread.data === undefined || unread.data.count === 0 ? null : (
              <span aria-hidden="true">
                <Badge tone="warning">
                  {unread.data.count > 99
                    ? t("notifications.badgeOverflow")
                    : formatNumber(unread.data.count, locale)}
                </Badge>
              </span>
            )}
          </Link>
        </div>
      ) : null}
      {data === undefined || data.project === null ? null : (
        <div className="p-screen__toolbar">
          <p className="p-screen__meta">
            {t("today.updated", {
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
            {t("today.refresh")}
          </Button>
        </div>
      )}
    </header>
  )

  if (today.isPending) {
    return (
      <div className="p-screen" aria-busy="true">
        {statusBanner}
        {header}
        <Skeleton lines={3} />
        <Skeleton lines={2} />
      </div>
    )
  }

  if (today.isError && today.data === undefined) {
    return (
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
              {t("today.retry")}
            </Button>
          }
        >
          {t("today.error")}
        </Banner>
      </div>
    )
  }

  const payload = today.data

  if (payload === undefined) {
    return (
      <div className="p-screen" aria-busy="true">
        {statusBanner}
        {header}
        <Skeleton lines={3} />
      </div>
    )
  }

  if (payload.project === null) {
    return (
      <div className="p-screen">
        {statusBanner}
        {header}
        <EmptyState
          title={t("today.emptyTitle")}
          description={t("today.emptyText")}
          action={
            <Link className="p-button p-button--primary p-button--md" to="/projects">
              {t("today.emptyAction")}
            </Link>
          }
        />
      </div>
    )
  }

  const maxAccepted = Math.max(1, ...payload.week.days.map((day) => day.accepted))
  const weekDays = payload.week.days.map((day) => ({
    label: new Intl.DateTimeFormat(locale, {
      weekday: "short",
      timeZone: "UTC",
    }).format(new Date(`${day.date}T00:00:00Z`)),
    value: day.accepted,
    max: maxAccepted,
    valueText: formatNumber(day.accepted, locale),
  }))
  const waiting =
    payload.requiresYou.escalations.length + payload.requiresYou.awaitingAcceptance.length

  return (
    <div className="p-screen">
      {statusBanner}
      {header}
      <section className="p-screen__section" aria-labelledby="today-requires-you">
        <h2 id="today-requires-you" className="p-screen__section-title">
          {t("today.sections.requiresYou")}
        </h2>
        {waiting === 0 ? (
          <p className="p-screen__meta">{t("today.quiet")}</p>
        ) : (
          <div className="p-screen__cards">
            {payload.requiresYou.escalations.map((escalation) => (
              <TodayEscalationCard
                key={escalation.id}
                escalation={escalation}
                canAnswer={editable}
                disabled={!online}
              />
            ))}
            {payload.requiresYou.awaitingAcceptance.map((intent) => (
              <Card
                key={intent.id}
                title={intent.title}
                tint="warning"
                footer={
                  editable ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={!online}
                      onClick={() => setAccepting(intent)}
                    >
                      {t("today.accept")}
                    </Button>
                  ) : undefined
                }
              >
                <p className="p-screen__meta">
                  {t("today.awaiting")} · {intent.project.name}
                </p>
              </Card>
            ))}
          </div>
        )}
      </section>
      <section className="p-screen__section" aria-labelledby="today-in-motion">
        <h2 id="today-in-motion" className="p-screen__section-title">
          {t("today.sections.inMotion")}
        </h2>
        {payload.inMotion.length === 0 ? (
          <p className="p-screen__meta">{t("today.quiet")}</p>
        ) : (
          <div className="p-screen__rows">
            {payload.inMotion.map((intent) => (
              <ListRow
                key={intent.id}
                title={intent.title}
                href={`/intents/${intent.id}`}
                meta={
                  <>
                    <Badge tone={intentTone(intent.status)}>{intent.status}</Badge>
                    {intent.stage === null ? null : <span> · {intent.stage.kind}</span>}
                  </>
                }
              />
            ))}
          </div>
        )}
      </section>
      <section className="p-screen__section" aria-labelledby="today-runners">
        <h2 id="today-runners" className="p-screen__section-title">
          {t("today.sections.runners")}
        </h2>
        {payload.runners.length === 0 ? (
          <p className="p-screen__meta">{t("today.quiet")}</p>
        ) : (
          <div className="p-screen__cards">
            {payload.runners.map((runner) => (
              <Card
                key={runner.id}
                title={runner.name}
                tint={runner.status === "online" ? "live" : undefined}
              >
                <p className="p-screen__meta">
                  {runner.os} / {runner.arch} · {runner.version}
                </p>
                <p className="p-screen__inline">
                  <StatusDot tone={runnerTone(runner.status)} label={runner.status} />
                </p>
              </Card>
            ))}
          </div>
        )}
      </section>
      <section className="p-screen__section" aria-labelledby="today-memory">
        <h2 id="today-memory" className="p-screen__section-title">
          {t("today.sections.memory")}
        </h2>
        <div className="p-screen__cards">
          <Card title={t("today.sections.memory")}>
            <p className="p-screen__meta">{t("today.memoryText")}</p>
            <p>
              <Link to="/memory" search={{ project: payload.project.key }}>
                {t("today.memoryLink")}
              </Link>
            </p>
          </Card>
        </div>
      </section>
      <section className="p-screen__section" aria-labelledby="today-week">
        <h2 id="today-week" className="p-screen__section-title">
          {t("today.sections.week")}
        </h2>
        <p className="p-screen__meta">{t("today.weekTotal", { total: payload.week.total })}</p>
        <WeekPulse
          days={weekDays}
          totalLabel={t("today.weekAria", { total: payload.week.total })}
          toggleLabel={t("today.weekToggle")}
          tableCaption={t("today.weekCaption")}
        />
      </section>
      {accepting === null ? null : (
        <TodayAcceptDialog
          intent={accepting}
          open={true}
          onOpenChange={(open) => {
            if (!open) setAccepting(null)
          }}
        />
      )}
    </div>
  )
}
