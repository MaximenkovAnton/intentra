import { QueryClient } from "@tanstack/react-query"
import { afterEach, describe, expect, it, vi } from "vitest"
import { createReadCache } from "./readCache"
import type { ReadCacheStorage } from "./readCache"
import { startPwaRuntime } from "./runtime"
import { createSessionBus } from "./session"
import type { InstallStore } from "./install"
import type { SessionBus, SessionChannel } from "./session"

type MessageListener = (event: { data: unknown }) => void

const createChannelPair = (): { first: SessionChannel; second: SessionChannel } => {
  const firstListeners = new Set<MessageListener>()
  const secondListeners = new Set<MessageListener>()
  return {
    first: {
      postMessage: (message) => {
        for (const listener of secondListeners) listener({ data: message })
      },
      addEventListener: (_type, listener) => {
        firstListeners.add(listener)
      },
      removeEventListener: (_type, listener) => {
        firstListeners.delete(listener)
      },
    },
    second: {
      postMessage: (message) => {
        for (const listener of firstListeners) listener({ data: message })
      },
      addEventListener: (_type, listener) => {
        secondListeners.add(listener)
      },
      removeEventListener: (_type, listener) => {
        secondListeners.delete(listener)
      },
    },
  }
}

const createStorage = (): ReadCacheStorage & { peek: () => unknown } => {
  let value: unknown
  return {
    load: async () => value,
    save: async (next) => {
      value = next
    },
    remove: async () => {
      value = undefined
    },
    peek: () => value,
  }
}

const fakeInstall = (): InstallStore => ({
  getState: () => "unsupported",
  subscribe: () => () => undefined,
  promptInstall: async () => undefined,
})

afterEach(() => {
  window.localStorage.clear()
  window.sessionStorage.clear()
})

describe("cross-tab session bus", () => {
  it("drops the authenticated cache in a second tab when another tab signs out", async () => {
    const pair = createChannelPair()
    const signOutTab: SessionBus = createSessionBus(pair.first)
    const receivingTab: SessionBus = createSessionBus(pair.second)
    const storage = createStorage()
    const cache = createReadCache({ storage })
    const queryClient = new QueryClient()
    await cache.restore(queryClient, { resolveOwner: async () => "user-a" })
    queryClient.setQueryData(["me"], { id: "user-a" })
    queryClient.setQueryData(["today", "alpha"], { project: { key: "alpha" } })
    await cache.persist(queryClient)
    expect(storage.peek()).toBeDefined()

    const onSignOut = vi.fn()
    const install = vi.fn(fakeInstall)
    const runtime = startPwaRuntime({
      queryClient,
      onSignOut,
      readCache: cache,
      sessionBus: receivingTab,
      install,
      intervalMs: 60_000,
    })
    expect(install).toHaveBeenCalledTimes(1)

    signOutTab.announceSignOut()

    await vi.waitFor(() => {
      expect(queryClient.getQueryData(["me"])).toBeUndefined()
    })
    await vi.waitFor(() => {
      expect(onSignOut).toHaveBeenCalledTimes(1)
    })
    expect(storage.peek()).toBeUndefined()

    queryClient.setQueryData(["today", "beta"], { project: { key: "beta" } })
    await cache.persist(queryClient)
    expect(storage.peek()).toBeUndefined()

    runtime.stop()
  })
})
