import { useState } from "react"
import { useTranslation } from "react-i18next"
import type { NotificationFilters } from "../api/readModels"
import { useNotifications, useUnreadCount } from "../api/readModels"
import type { NotificationItem } from "../api/types"
import { NotificationRow } from "../components/shell/NotificationRow"
import { useOnline } from "../components/LiveStatusBanner"
import { Banner, Button, EmptyState, Skeleton, Tabs, Toast } from "../ui/primitives"

const PAGE_LIMIT = 50
const DAY_MS = 86_400_000

type InboxTab = "all" | "unread"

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
    if (last !== undefined && last.key === key) {
      last.items.push(item)
    } else {
      groups.push({ key, label, items: [item] })
    }
  }
  return groups
}

export const NotificationsPage = () => {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? "ru"
  const online = useOnline()
  const [tab, setTab] = useState<InboxTab>("all")
  const [markReadFailed, setMarkReadFailed] = useState(false)
  const filters: NotificationFilters = {
    limit: PAGE_LIMIT,
    ...(tab === "unread" ? { unread: true } : {}),
  }
  const notifications = useNotifications(filters)
  const unread = useUnreadCount()

  const data = notifications.data
  const items = data?.items ?? []
  const isColdError = notifications.isError && data === undefined
  const isDegraded = notifications.isError && data !== undefined
  const unreadCount = unread.data?.count ?? data?.unreadCount ?? 0
  const groups = groupNotifications(items, locale, {
    today: t("notifications.groups.today"),
    yesterday: t("notifications.groups.yesterday"),
  })

  const retry = () => {
    void notifications.refetch()
    void unread.refetch()
  }

  const list = notifications.isPending ? (
    <section className="p-screen__section" aria-busy="true" aria-label={t("notifications.title")}>
      <Skeleton lines={4} />
    </section>
  ) : items.length === 0 ? (
    <EmptyState
      title={t("notifications.empty")}
      description={t("notifications.emptyHint")}
    />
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
                onMarkReadError={() => setMarkReadFailed(true)}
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
          <p className="p-screen__meta">{t("notifications.unreadCount", { count: unreadCount })}</p>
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
          {t("notifications.degraded")}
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
      <Tabs
        label={t("notifications.title")}
        value={tab}
        onChange={(value) => {
          setTab(value === "unread" ? "unread" : "all")
        }}
        items={[
          { value: "all", label: t("notifications.tabs.all"), content: list },
          { value: "unread", label: t("notifications.tabs.unread"), content: list },
        ]}
      />
      {markReadFailed ? (
        <Toast
          severity="danger"
          message={t("notifications.markReadError")}
          dismissLabel={t("common.close")}
          onDismiss={() => {
            setMarkReadFailed(false)
          }}
        />
      ) : null}
    </section>
  )
}
