import { SESSION_CHANNEL_NAME } from "./cacheNames"

export type SessionMessage = { type: "sign-out" }

export type SessionChannel = {
  postMessage: (message: SessionMessage) => void
  addEventListener: (type: "message", listener: (event: { data: unknown }) => void) => void
  removeEventListener: (type: "message", listener: (event: { data: unknown }) => void) => void
  close?: () => void
}

export type SessionBus = {
  announceSignOut: () => void
  subscribeSignOut: (listener: (message: SessionMessage) => void) => () => void
  close: () => void
}

const isSignOutMessage = (value: unknown): value is SessionMessage =>
  typeof value === "object" && value !== null && "type" in value && value.type === "sign-out"

export const createSessionBus = (channel?: SessionChannel | null): SessionBus => {
  const resolved =
    channel ??
    (typeof BroadcastChannel === "function"
      ? new BroadcastChannel(SESSION_CHANNEL_NAME)
      : null)
  return {
    announceSignOut: () => {
      if (resolved === null) return
      try {
        resolved.postMessage({ type: "sign-out" })
      } catch {
        return
      }
    },
    subscribeSignOut: (listener) => {
      if (resolved === null) return () => undefined
      const handler = (event: { data: unknown }): void => {
        if (isSignOutMessage(event.data)) listener(event.data)
      }
      resolved.addEventListener("message", handler)
      return () => {
        resolved.removeEventListener("message", handler)
      }
    },
    close: () => {
      resolved?.close?.()
    },
  }
}

export const sessionBus = createSessionBus()
