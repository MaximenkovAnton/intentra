import { useState } from "react"
import { useTranslation } from "react-i18next"
import { Link } from "@tanstack/react-router"
import type { NotificationFilters } from "../api/readModels"
import { useNotifications } from "../api/readModels"
import type { NotificationItem } from "../api/types"
import { NotificationRow } from "../components/shell/NotificationRow"
import { useRouteWorkspace } from "../components/shell/useRouteWorkspace"
import { useOnline } from "../components/LiveStatusBanner"
import { Banner } from "../ui/primitives/Banner"
import { Button } from "../ui/primitives/Button"
import { EmptyState } from "../ui/primitives/EmptyState"
import { Segmented } from "../ui/primitives/Segmented"
import { Skeleton } from "../ui/primitives/Skeleton"

const PAGE_LIMIT = 50
const DAY_MS = 86_400_000

type JournalFilter = "history" | "resolved" | "read"

type NotificationGroup = {
  key: string
  label: string
  items: NotificationItem[]
}

const startOfDay = (date: Date): number =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()

const dayLabel = (
  date: Date,
  now: Date,
  locale: string,
  labels: { today: string; yesterday: string },
): string => {
  const difference = Math.round((startOfDay(now) - startOfDay(date)) / DAY_MS)
  if (difference === 0) return labels.today
  if (difference === 1) return labels.yesterday
  return new Intl.DateTimeFormat(locale, { day: "numeric", month: "long" }).format(date)
}

const groupNotifications = (
  items: NotificationItem[],
  locale: string,
  labels: { today: string; yesterday: string },
): NotificationGroup[] => {
  const now = new Date()
  const groups: NotificationGroup[] = []
  for (const item of items) {
    const date = new Date(item.createdAt)
    if (Number.isNaN(date.getTime())) continue
    const key = String(startOfDay(date))
    const label = dayLabel(date, now, locale, labels)
    const last = groups[groups.length - 1]
    if (last !== undefined && last.key === key) last.items.push(item)
    else groups.push({ key, label, items: [item] })
  }
  return groups
}

export const NotificationsPage = () => {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? "ru"
  const online = useOnline()
  const route = useRouteWorkspace()
  const workspaceKey = route.workspace?.key ?? null
  const [filter, setFilter] = useState<JournalFilter>("history")
  const filters: NotificationFilters = { limit: PAGE_LIMIT, status: filter }
  const notifications = useNotifications(filters, workspaceKey)

  const data = notifications.data
  const items = data?.items ?? []
  const isColdError = notifications.isError && data === undefined
  const isDegraded = notifications.isError && data !== undefined
  const groups = groupNotifications(items, locale, {
    today: t("notifications.groups.today"),
    yesterday: t("notifications.groups.yesterday"),
  })

  const retry = () => {
    void notifications.refetch()
  }

  const list = notifications.isPending ? (
    <section className="p-screen__section" aria-busy="true" aria-label={t("notifications.title")}>
      <Skeleton lines={4} />
    </section>
  ) : items.length === 0 ? (
    <EmptyState title={t("notifications.journal.empty")} description={t("notifications.journal.emptyHint")} />
  ) : (
    <div className="p-screen__rows">
      {groups.map((group) => (
        <section key={group.key} className="p-screen__section" aria-label={group.label}>
          <h2 className="p-screen__section-title">{group.label}</h2>
          <div className="p-screen__rows">
            {group.items.map((item) => (
              <NotificationRow
                key={item.id}
                notification={item}
                workspaceLabel={route.workspace?.name}
              />
            ))}
          </div>
        </section>
      ))}
    </div>
  )

  return (
    <section className="p-screen" aria-labelledby="notifications-title">
      <header className="p-screen__header">
        <div className="p-screen__heading">
          <h1 id="notifications-title">{t("notifications.title")}</h1>
          <p className="p-screen__meta">{t("notifications.journal.subtitle")}</p>
        </div>
        <div className="p-screen__toolbar">
          <Link
            className="p-button p-button--secondary p-button--sm"
            to="/work"
            search={{ workspace: workspaceKey ?? undefined }}
          >
            {t("notifications.journal.toWork")}
          </Link>
        </div>
      </header>
      {online ? null : <Banner severity="danger">{t("notifications.offline")}</Banner>}
      {isDegraded ? (
        <Banner
          severity="warning"
          action={
            <Button size="sm" variant="secondary" onClick={retry}>
              {t("notifications.retry")}
            </Button>
          }
        >
          {t("common.staleData")}
        </Banner>
      ) : null}
      {isColdError ? (
        <Banner
          severity="actionError"
          action={
            <Button size="sm" variant="secondary" onClick={retry}>
              {t("notifications.retry")}
            </Button>
          }
        >
          {t("notifications.error")}
        </Banner>
      ) : null}
      <Segmented
        label={t("notifications.journal.filtersLabel")}
        value={filter}
        onChange={(value) => {
          setFilter(value === "resolved" ? "resolved" : value === "read" ? "read" : "history")
        }}
        options={[
          { value: "history", label: t("notifications.journal.filters.all") },
          { value: "resolved", label: t("notifications.journal.filters.resolved") },
          { value: "read", label: t("notifications.journal.filters.read") },
        ]}
      />
      {list}
    </section>
  )
}
