import { useQueryClient } from "@tanstack/react-query"
import { useEffect, useRef, useState } from "react"
import type { QueryClient } from "@tanstack/react-query"
import type { NotificationItem, SseEvent } from "./types"

const SSE_EVENT_TYPES = [
  "intent.updated",
  "stage.updated",
  "job.updated",
  "question.batch_created",
  "question.batch_answered",
  "finding.created",
  "runner.updated",
  "queue.updated",
  "memory.updated",
  "notification.created",
  "notification.read",
] as const

export const RECONNECT_BASE_MS = 1_000
export const RECONNECT_MAX_MS = 30_000

export type EventStreamStatus = "connecting" | "open" | "error"

export type NotificationArrival = {
  id: string
  kind: NotificationItem["kind"]
  title: string
  unreadCount: number
  intentId: string | null
  runnerId: string | null
}

const INVALIDATION_PREFIXES: Record<SseEvent["type"], readonly (readonly string[])[]> = {
  "intent.updated": [["intents"], ["study"], ["today"], ["notifications"], ["work"]],
  "stage.updated": [["intents"], ["study"], ["today"], ["notifications"], ["work"]],
  "job.updated": [["intents"], ["study"], ["today"], ["notifications"], ["work"], ["workspaces", "queue"]],
  "question.batch_created": [["intents"], ["today"], ["work"]],
  "question.batch_answered": [["intents"], ["today"], ["notifications"], ["work"]],
  "finding.created": [["intents"], ["today"], ["work"]],
  "runner.updated": [["runners"], ["projects", "runners"], ["study"], ["today"], ["work"], ["workspaces", "queue"]],
  "queue.updated": [["runners"], ["projects", "runners"], ["work"], ["workspaces", "queue"]],
  "memory.updated": [["memory"], ["study"]],
  "notification.created": [["notifications"]],
  "notification.read": [["notifications"]],
}

const NOTIFICATION_KINDS: readonly NotificationItem["kind"][] = [
  "escalation",
  "acceptance",
  "gate_failed",
  "runner_offline",
]

const reload = (queryClient: QueryClient, type: SseEvent["type"]): void => {
  for (const queryKey of INVALIDATION_PREFIXES[type]) {
    void queryClient.invalidateQueries({ queryKey })
  }
}

const isSseType = (value: string): value is SseEvent["type"] =>
  SSE_EVENT_TYPES.some((type) => type === value)

const isNotificationKind = (value: unknown): value is NotificationItem["kind"] =>
  typeof value === "string" && NOTIFICATION_KINDS.some((kind) => kind === value)

const optionalId = (value: unknown): string | null => (typeof value === "string" ? value : null)

const parseNotificationArrival = (frame: SseEvent): NotificationArrival | null => {
  if (frame.type !== "notification.created") return null
  const data = frame.data ?? {}
  const id = data["notificationId"]
  const kind = data["kind"]
  const title = data["title"]
  const unreadCount = data["unreadCount"]
  if (
    typeof id !== "string" ||
    !isNotificationKind(kind) ||
    typeof title !== "string" ||
    typeof unreadCount !== "number"
  ) {
    return null
  }
  return {
    id,
    kind,
    title,
    unreadCount,
    intentId: optionalId(data["intentId"]),
    runnerId: optionalId(data["runnerId"]),
  }
}

const streamUrl = (projectKey: string | null, lastEventId: string | null): string => {
  const params = new URLSearchParams()
  if (projectKey !== null && projectKey.length > 0) params.set("project", projectKey)
  if (lastEventId !== null) params.set("lastEventId", lastEventId)
  const query = params.toString()
  return query === "" ? "/api/events" : `/api/events?${query}`
}

const useEventStream = (
  projectKey: string | null,
  enabled: boolean,
  onNotification?: (notification: NotificationArrival) => void,
): EventStreamStatus => {
  const queryClient = useQueryClient()
  const [status, setStatus] = useState<EventStreamStatus>("connecting")
  const notificationHandler = useRef(onNotification)

  useEffect(() => {
    notificationHandler.current = onNotification
  }, [onNotification])

  useEffect(() => {
    if (!enabled || typeof EventSource === "undefined") return
    let source: EventSource | null = null
    let timer: ReturnType<typeof setTimeout> | undefined
    let stopped = false
    let attempt = 0
    let lastEventId: string | null = null

    const scheduleReconnect = (): void => {
      if (stopped) return
      const delay = Math.min(RECONNECT_MAX_MS, RECONNECT_BASE_MS * 2 ** attempt)
      attempt += 1
      timer = setTimeout(connect, delay)
    }

    const connect = (): void => {
      if (stopped) return
      const current = new EventSource(streamUrl(projectKey, lastEventId))
      source = current
      current.onopen = () => {
        attempt = 0
        setStatus("open")
      }
      current.onerror = () => {
        current.close()
        if (source === current) source = null
        setStatus("error")
        scheduleReconnect()
      }
      for (const type of SSE_EVENT_TYPES) {
        current.addEventListener(type, (event) => {
          const message = event as MessageEvent<string>
          if (message.lastEventId !== "") lastEventId = message.lastEventId
          try {
            const parsed: unknown = JSON.parse(message.data)
            if (typeof parsed === "object" && parsed !== null && "type" in parsed) {
              const frame = parsed as SseEvent
              if (isSseType(frame.type)) {
                reload(queryClient, frame.type)
                if (frame.type === "notification.created") {
                  const arrival = parseNotificationArrival(frame)
                  if (arrival !== null) notificationHandler.current?.(arrival)
                }
                return
              }
            }
          } catch {
            return
          }
          reload(queryClient, type)
        })
      }
    }

    setStatus("connecting")
    connect()

    return () => {
      stopped = true
      if (timer !== undefined) clearTimeout(timer)
      source?.close()
    }
  }, [projectKey, enabled, queryClient])

  return status
}

export const useProjectEvents = (projectKey: string | null): EventStreamStatus =>
  useEventStream(projectKey, projectKey !== null && projectKey.length > 0)

export const useShellEvents = (
  onNotification?: (notification: NotificationArrival) => void,
): EventStreamStatus => useEventStream(null, true, onNotification)

export const useUserEvents = (): EventStreamStatus => useEventStream(null, true)
