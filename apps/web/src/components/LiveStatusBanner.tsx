import { useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import type { EventStreamStatus } from "../api/events"
import { announce } from "./shell/LiveRegions"
import { Banner } from "../ui/primitives"

export const HEARTBEAT_TICK_MS = 30_000

export const useOnline = (): boolean => {
  const [online, setOnline] = useState(() =>
    typeof navigator === "undefined" ? true : navigator.onLine,
  )

  useEffect(() => {
    const goOnline = () => {
      setOnline(true)
    }
    const goOffline = () => {
      setOnline(false)
    }
    window.addEventListener("online", goOnline)
    window.addEventListener("offline", goOffline)
    return () => {
      window.removeEventListener("online", goOnline)
      window.removeEventListener("offline", goOffline)
    }
  }, [])

  return online
}

export const useHeartbeatClock = (online: boolean): number => {
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (!online) return undefined
    setNow(Date.now())
    const timer = window.setInterval(() => setNow(Date.now()), HEARTBEAT_TICK_MS)
    return () => {
      window.clearInterval(timer)
    }
  }, [online])

  return now
}

export type LiveStatusBannerProps = {
  stream?: EventStreamStatus
  online: boolean
}

export const LiveStatusBanner = ({ stream = "open", online }: LiveStatusBannerProps) => {
  const { t } = useTranslation()
  const message = !online
    ? t("live.offline")
    : stream === "error"
      ? t("live.paused")
      : null
  const previous = useRef<string | null>(null)

  useEffect(() => {
    if (message !== null) {
      announce("connectivity", message)
    } else if (previous.current !== null) {
      announce("connectivity", t("live.restored"))
    }
    previous.current = message
  }, [message, t])

  if (message === null) return null
  return <Banner severity={online ? "warning" : "danger"}>{message}</Banner>
}
