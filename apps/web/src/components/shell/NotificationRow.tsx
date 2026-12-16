import { useTranslation } from "react-i18next"
import { notificationTargetPath } from "@intentra/contracts"
import type { NotificationItem } from "../../api/types"
import { formatDateTime } from "../../i18n/format"
import { NotificationKindIcon } from "./notificationKind"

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

const stateLabelKey = (status: NotificationItem["status"]): string | null => {
  if (status === "resolved") return "notifications.states.resolved"
  if (status === "read") return "notifications.states.read"
  return null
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
  workspaceLabel?: string
  onActivate?: () => void
  className?: string
}

export const NotificationRow = ({
  notification,
  workspaceLabel,
  onActivate,
  className,
}: NotificationRowProps) => {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? "ru"
  const stateKey = stateLabelKey(notification.status)
  const scope =
    workspaceLabel === undefined || workspaceLabel === ""
      ? notification.projectKeys.join(", ")
      : [workspaceLabel, notification.projectKeys.join(", ")].filter(Boolean).join(" · ")

  return (
    <a
      className={["p-notification-row", className].filter(Boolean).join(" ")}
      href={notificationTargetPath(notification)}
      data-status={notification.status}
      data-kind={notification.kind}
      onClick={onActivate}
    >
      <NotificationKindIcon kind={notification.kind} />
      <span className="p-notification-row__body">
        <span className="p-notification-row__title">{notification.title}</span>
        <span className="p-notification-row__meta">
          <span className="p-notification-row__kind">{t(kindLabelKey(notification.kind))}</span>
          {scope === "" ? null : <span className="p-notification-row__scope">{scope}</span>}
          {stateKey === null ? null : (
            <span className="p-notification-row__state">{t(stateKey)}</span>
          )}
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
