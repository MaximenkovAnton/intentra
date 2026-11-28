import { Link } from "@tanstack/react-router"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import {
  useMarkAllNotificationsRead,
  useNotifications,
  useUnreadCount,
} from "../../api/readModels"
import { BellIcon } from "../../ui/icons"
import { Button, Popover } from "../../ui/primitives"
import { NotificationRow } from "./NotificationRow"

const badgeText = (count: number): string => (count > 99 ? "99+" : String(count))

const PopoverContent = ({ onNavigate }: { onNavigate: () => void }) => {
  const { t } = useTranslation()
  const notifications = useNotifications({ sort: "unread_first", limit: 5 })
  const markAllRead = useMarkAllNotificationsRead()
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
              <NotificationRow notification={item} onOpen={onNavigate} />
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
  const unread = useUnreadCount()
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
        onNavigate={() => {
          setOpen(false)
        }}
      />
    </Popover>
  )
}
