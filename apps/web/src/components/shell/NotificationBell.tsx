import { Link } from "@tanstack/react-router"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import {
  useMarkAllNotificationsRead,
  useMarkNotificationRead,
  useNotifications,
  useUnreadCount,
} from "../../api/readModels"
import { BellIcon } from "../../ui/icons"
import { Button } from "../../ui/primitives/Button"
import { Popover } from "../../ui/primitives/Popover"
import { NotificationRow } from "./NotificationRow"
import { useRouteWorkspace } from "./useRouteWorkspace"

const badgeText = (count: number): string => (count > 99 ? "99+" : String(count))

const PopoverContent = ({
  workspaceKey,
  onNavigate,
}: {
  workspaceKey: string | null
  onNavigate: () => void
}) => {
  const { t } = useTranslation()
  const notifications = useNotifications({ unread: true, limit: 5 }, workspaceKey)
  const markAllRead = useMarkAllNotificationsRead()
  const markRead = useMarkNotificationRead()
  const items = notifications.data?.items ?? []

  return (
    <div className="p-notification-popover__body">
      {items.length === 0 ? (
        notifications.isPending ? null : (
          <p className="p-notification-popover__empty">{t("notifications.empty")}</p>
        )
      ) : (
        <ul className="p-notification-list">
          {items.map((item) => (
            <li key={item.id}>
              <NotificationRow
                notification={item}
                onActivate={() => {
                  if (item.status === "unread") markRead.mutate(item.id)
                  onNavigate()
                }}
              />
            </li>
          ))}
        </ul>
      )}
      <div className="p-notification-popover__actions">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            markAllRead.mutate()
          }}
        >
          {t("notifications.actions.markAll")}
        </Button>
        <Link className="p-notification-popover__all" to="/notifications" onClick={onNavigate}>
          {t("notifications.actions.viewAll")}
        </Link>
      </div>
    </div>
  )
}

export const NotificationBell = () => {
  const { t } = useTranslation()
  const route = useRouteWorkspace()
  const workspaceKey = route.workspace?.key ?? null
  const unread = useUnreadCount(workspaceKey)
  const [open, setOpen] = useState(false)
  const count = unread.data?.count ?? 0
  const label =
    count === 0
      ? t("notifications.bellLabel")
      : count === 1
        ? t("notifications.bellLabelOne")
        : count > 99
          ? t("notifications.bellLabelOverflow")
          : t("notifications.bellLabelMany", { count })

  return (
    <Popover
      trigger={
        <button type="button" className="p-topbar__bell">
          <BellIcon />
          {count > 0 ? (
            <span className="p-topbar__bell-badge" aria-hidden="true">
              {count > 99 ? t("notifications.badgeOverflow") : badgeText(count)}
            </span>
          ) : null}
        </button>
      }
      label={label}
      closeLabel={t("common.close")}
      className="p-notification-popover"
      open={open}
      onOpenChange={setOpen}
    >
      <PopoverContent
        workspaceKey={workspaceKey}
        onNavigate={() => {
          setOpen(false)
        }}
      />
    </Popover>
  )
}
