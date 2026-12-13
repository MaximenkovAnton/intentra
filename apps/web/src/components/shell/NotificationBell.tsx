import { Link } from "@tanstack/react-router"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import type { ActiveNotificationItem } from "@intentra/contracts"
import { useActiveNotifications, useMarkAllNotificationsRead } from "../../api/readModels"
import { BellIcon } from "../../ui/icons"
import { Button } from "../../ui/primitives/Button"
import { Popover } from "../../ui/primitives/Popover"
import { ActiveNotificationRow } from "./ActiveNotificationRow"
import { useRouteWorkspace } from "./useRouteWorkspace"

const PopoverContent = ({
  items,
  isPending,
  onNavigate,
}: {
  items: ReadonlyArray<ActiveNotificationItem>
  isPending: boolean
  onNavigate: () => void
}) => {
  const { t } = useTranslation()
  const markAllRead = useMarkAllNotificationsRead()

  return (
    <div className="p-notification-popover__body">
      {items.length === 0 ? (
        isPending ? null : (
          <p className="p-notification-popover__empty">{t("notifications.active.empty")}</p>
        )
      ) : (
        <ul className="p-notification-list">
          {items.map((item) => (
            <li key={item.id}>
              <ActiveNotificationRow item={item} onActivate={onNavigate} />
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
  const active = useActiveNotifications(workspaceKey)
  const [open, setOpen] = useState(false)
  const total = active.data?.total ?? 0
  const label =
    total === 0
      ? t("notifications.bellLabel")
      : total === 1
        ? t("notifications.bellLabelOne")
        : t("notifications.bellLabelMany", { count: total })

  return (
    <Popover
      trigger={
        <button type="button" className="p-topbar__bell">
          <BellIcon />
          {total > 0 ? (
            <span className="p-topbar__bell-badge" aria-hidden="true">
              {total}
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
        items={active.data?.items ?? []}
        isPending={active.isPending}
        onNavigate={() => {
          setOpen(false)
        }}
      />
    </Popover>
  )
}
