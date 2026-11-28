import { useNavigate } from "@tanstack/react-router"
import type { MouseEvent } from "react"
import { useTranslation } from "react-i18next"
import { useMarkNotificationRead } from "../../api/readModels"
import type { NotificationItem } from "../../api/types"
import { formatDateTime } from "../../i18n/format"

export type NotificationTarget = {
  kind: NotificationItem["kind"]
  intentId: string | null
  runnerId: string | null
}

export const notificationHref = (target: NotificationTarget): string => {
  if (target.kind === "runner_offline") {
    return target.runnerId === null ? "/notifications" : `/runners?runner=${target.runnerId}`
  }
  return target.intentId === null ? "/notifications" : `/intents/${target.intentId}`
}

const kindLabelKey = (kind: NotificationItem["kind"]): string => {
  switch (kind) {
    case "gate_failed":
      return "notifications.kinds.gateFailed"
    case "runner_offline":
      return "notifications.kinds.runnerOffline"
    case "acceptance":
      return "notifications.kinds.acceptance"
    case "escalation":
      return "notifications.kinds.escalation"
  }
}

const relativeTime = (value: string, locale: string): string => {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  const seconds = Math.round((date.getTime() - Date.now()) / 1000)
  const formatter = new Intl.RelativeTimeFormat(locale, { numeric: "auto" })
  const abs = Math.abs(seconds)
  if (abs < 60) return formatter.format(seconds, "second")
  if (abs < 3_600) return formatter.format(Math.round(seconds / 60), "minute")
  if (abs < 86_400) return formatter.format(Math.round(seconds / 3_600), "hour")
  return formatter.format(Math.round(seconds / 86_400), "day")
}

export type NotificationRowProps = {
  notification: NotificationItem
  onOpen?: (notification: NotificationItem) => void
  onMarkReadError?: () => void
  className?: string
}

export const NotificationRow = ({
  notification,
  onOpen,
  onMarkReadError,
  className,
}: NotificationRowProps) => {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const markRead = useMarkNotificationRead()
  const unread = notification.status === "unread"
  const locale = i18n.resolvedLanguage ?? "ru"
  const href = notificationHref(notification)

  const open = (event: MouseEvent<HTMLAnchorElement>): void => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return
    }
    event.preventDefault()
    const land = () => {
      onOpen?.(notification)
      void navigate({ href })
    }
    if (!unread) {
      land()
      return
    }
    markRead.mutate(notification.id, {
      onSuccess: land,
      onError: () => {
        onMarkReadError?.()
      },
    })
  }

  return (
    <a
      className={["p-notification-row", className].filter(Boolean).join(" ")}
      href={href}
      data-status={notification.status}
      data-kind={notification.kind}
      onClick={open}
    >
      {unread ? <span className="p-notification-row__dot" aria-hidden="true" /> : null}
      <span className="p-notification-row__body">
        <span className="p-notification-row__title">{notification.title}</span>
        <span className="p-notification-row__meta">
          <span className="p-notification-row__kind">{t(kindLabelKey(notification.kind))}</span>
          <time
            className="p-notification-row__time"
            dateTime={notification.createdAt}
            title={formatDateTime(notification.createdAt, locale)}
          >
            {relativeTime(notification.createdAt, locale)}
          </time>
        </span>
      </span>
    </a>
  )
}
