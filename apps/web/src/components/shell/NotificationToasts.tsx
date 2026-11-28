import { useNavigate } from "@tanstack/react-router"
import { useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import type { NotificationArrival } from "../../api/events"
import { ToastStack } from "../../ui/primitives"
import type { ToastProps } from "../../ui/primitives"
import { notificationHref } from "./NotificationRow"

export type NotificationArrivalEntry = {
  key: number
  arrival: NotificationArrival
}

type NotificationToastsProps = {
  arrivals: readonly NotificationArrivalEntry[]
}

export const NotificationToasts = ({ arrivals }: NotificationToastsProps) => {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [toasts, setToasts] = useState<ToastProps[]>([])
  const lastKey = useRef(0)

  useEffect(() => {
    const pending = arrivals.filter((entry) => entry.key > lastKey.current)
    if (pending.length === 0) return
    const last = arrivals[arrivals.length - 1]
    if (last !== undefined) lastKey.current = last.key
    setToasts((current) => {
      const next = [...current]
      for (const { arrival } of pending) {
        if (arrival.kind !== "escalation" && arrival.kind !== "acceptance") continue
        const message =
          arrival.kind === "escalation"
            ? t("notifications.toasts.escalation", { title: arrival.title })
            : t("notifications.toasts.acceptance", { title: arrival.title })
        next.push({
          severity: "info",
          message,
          action: {
            label: t("notifications.actions.open"),
            onClick: () => {
              void navigate({ href: notificationHref(arrival) })
            },
          },
        })
      }
      return next.slice(-20)
    })
  }, [arrivals, navigate, t])

  if (toasts.length === 0) return null

  return (
    <div className="p-notification-toasts">
      <ToastStack
        toasts={toasts}
        onDismiss={(index) => {
          setToasts((current) => current.filter((_, position) => position !== index))
        }}
      />
    </div>
  )
}
