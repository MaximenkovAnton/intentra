import { useTranslation } from "react-i18next"
import { notificationTargetPath } from "@intentra/contracts"
import type { ActiveNotificationItem } from "@intentra/contracts"
import { useMarkNotificationRead } from "../../api/readModels"
import { formatDateTime } from "../../i18n/format"
import { formatRelativeTime } from "../../i18n/time"
import { pluralCategory } from "../../i18n/plural"
import { NotificationKindIcon } from "./notificationKind"

const kindLabelKey = (kind: ActiveNotificationItem["kind"]): string => {
  switch (kind) {
    case "gate_failed":
      return "notifications.active.kinds.gateFailed"
    case "runner_offline":
      return "notifications.active.kinds.runnerOffline"
    case "acceptance":
      return "notifications.active.kinds.acceptance"
    case "escalation":
      return "notifications.active.kinds.escalation"
  }
}

export type ActiveNotificationRowProps = {
  item: ActiveNotificationItem
  workspaceName?: string
  onActivate?: () => void
  className?: string
}

export const ActiveNotificationRow = ({
  item,
  workspaceName,
  onActivate,
  className,
}: ActiveNotificationRowProps) => {
  const { t, i18n } = useTranslation()
  const markRead = useMarkNotificationRead()
  const locale = i18n.resolvedLanguage ?? "ru"
  const now = new Date()
  const age = formatRelativeTime(new Date(now.getTime() - item.ageMs), now, locale)
  const projects = item.projectKeys.join(", ")
  const scope =
    workspaceName === undefined || workspaceName === ""
      ? projects
      : [workspaceName, projects].filter((part) => part !== "").join(" · ")

  return (
    <a
      className={["p-notification-row", className].filter(Boolean).join(" ")}
      href={notificationTargetPath(item)}
      data-kind={item.kind}
      data-group-id={item.id}
      onClick={() => {
        for (const notificationId of item.notificationIds) markRead.mutate(notificationId)
        onActivate?.()
      }}
    >
      <NotificationKindIcon kind={item.kind} />
      <span className="p-notification-row__body">
        <span className="p-notification-row__title">{item.title}</span>
        <span className="p-notification-row__meta">
          <span className="p-notification-row__kind">{t(kindLabelKey(item.kind))}</span>
          {scope === "" ? null : <span className="p-notification-row__scope">{scope}</span>}
          {item.questionCount > 0 ? (
            <span className="p-notification-row__questions">
              {t(`notifications.active.questions.${pluralCategory(item.questionCount)}`, {
                count: item.questionCount,
              })}
            </span>
          ) : null}
          <time
            className="p-notification-row__time"
            dateTime={item.createdAt}
            title={formatDateTime(item.createdAt, locale)}
          >
            {age}
          </time>
        </span>
      </span>
    </a>
  )
}
