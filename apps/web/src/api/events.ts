import { useQueryClient } from "@tanstack/react-query"
import { useEffect, useState } from "react"
import type { QueryClient } from "@tanstack/react-query"
import type { SseEvent } from "./types"

const SSE_EVENT_TYPES = [
  "intent.updated",
  "stage.updated",
  "job.updated",
  "escalation.created",
  "escalation.answered",
  "finding.created",
  "runner.updated",
  "memory.updated",
] as const

export const RECONNECT_BASE_MS = 1_000
export const RECONNECT_MAX_MS = 30_000

export type EventStreamStatus = "connecting" | "open" | "error"

const INVALIDATION_PREFIXES: Record<SseEvent["type"], readonly (readonly string[])[]> = {
  "intent.updated": [["intents"], ["today"]],
  "stage.updated": [["intents"], ["today"]],
  "job.updated": [["intents"], ["today"]],
  "escalation.created": [["intents"], ["today"]],
  "escalation.answered": [["intents"], ["today"]],
  "finding.created": [["intents"], ["today"]],
  "runner.updated": [["runners"], ["projects", "runners"], ["today"]],
  "memory.updated": [["memory"]],
}

const reload = (queryClient: QueryClient, type: SseEvent["type"]): void => {
  for (const queryKey of INVALIDATION_PREFIXES[type]) {
    void queryClient.invalidateQueries({ queryKey })
  }
}

const isSseType = (value: string): value is SseEvent["type"] =>
  SSE_EVENT_TYPES.some((type) => type === value)

const streamUrl = (projectKey: string | null, lastEventId: string | null): string => {
  const params = new URLSearchParams()
  if (projectKey !== null && projectKey.length > 0) params.set("project", projectKey)
  if (lastEventId !== null) params.set("lastEventId", lastEventId)
  const query = params.toString()
  return query === "" ? "/api/events" : `/api/events?${query}`
}

const useEventStream = (projectKey: string | null, enabled: boolean): EventStreamStatus => {
  const queryClient = useQueryClient()
  const [status, setStatus] = useState<EventStreamStatus>("connecting")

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
              const eventType = (parsed as SseEvent).type
              if (isSseType(eventType)) {
                reload(queryClient, eventType)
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

export const useUserEvents = (): EventStreamStatus => useEventStream(null, true)
