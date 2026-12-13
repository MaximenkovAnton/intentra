import { hydrate } from "@tanstack/react-query"
import type { QueryClient } from "@tanstack/react-query"
import {
  persistQueryClientSave,
  persistQueryClientSubscribe,
} from "@tanstack/query-persist-client-core"
import type { PersistedClient, Persister } from "@tanstack/query-persist-client-core"
import { createStore, del, get, set } from "idb-keyval"
import { isAuthRequiredError } from "../api/errors"
import {
  READ_CACHE_BUSTER,
  READ_CACHE_CAP_BYTES,
  READ_CACHE_DB,
  READ_CACHE_KEY,
  READ_CACHE_STORE,
  READ_CACHE_TTL_MS,
  READ_CACHE_VOIDED_KEY,
} from "./cacheNames"

export type ReadCacheEnvelope = PersistedClient & {
  ownerId: string
  createdAt: number
}

export type ReadCacheStorage = {
  load: () => Promise<unknown>
  save: (value: ReadCacheEnvelope) => Promise<void>
  remove: () => Promise<void>
}

export type ResolveOwner = () => Promise<string>

export type ReadCacheOptions = {
  storage?: ReadCacheStorage
  now?: () => number
}

export type ReadCache = {
  restore: (queryClient: QueryClient, options: { resolveOwner: ResolveOwner }) => Promise<boolean>
  start: (queryClient: QueryClient) => () => void
  persist: (queryClient: QueryClient) => Promise<void>
  clear: () => Promise<void>
  discard: () => Promise<void>
  disable: () => void
  isVoided: () => boolean
}

const ALLOWED_PREFIXES: ReadonlyArray<ReadonlyArray<unknown>> = [
  ["me"],
  ["me", "context"],
  ["today"],
  ["work"],
  ["intents", "search"],
  ["projects"],
  ["projects", "detail"],
  ["projects", "runners"],
  ["runners"],
  ["runners", "detail"],
  ["memory", "bundle"],
  ["memory", "graph"],
  ["memory", "health"],
  ["memory", "search"],
  ["notifications", "list"],
  ["notifications", "unread-count"],
]

const DENIED_PREFIXES: ReadonlyArray<ReadonlyArray<unknown>> = [
  ["intents", "detail"],
  ["intents", "spec"],
  ["intents", "messages"],
  ["intents", "findings"],
  ["intents", "plan"],
  ["intents", "evidence"],
  ["intents", "overview"],
  ["intents", "versions"],
  ["projects", "members"],
  ["memory", "intent"],
  ["search"],
  ["settings"],
]

const matchesPrefix = (key: readonly unknown[], prefix: readonly unknown[]): boolean =>
  prefix.every((segment, index) => key[index] === segment)

export const isPersistedQueryKey = (key: readonly unknown[]): boolean =>
  ALLOWED_PREFIXES.some((prefix) => matchesPrefix(key, prefix)) &&
  !DENIED_PREFIXES.some((prefix) => matchesPrefix(key, prefix))

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null

const isEnvelope = (value: unknown): value is ReadCacheEnvelope => {
  if (!isRecord(value)) return false
  if (typeof value.buster !== "string") return false
  if (typeof value.ownerId !== "string") return false
  if (typeof value.timestamp !== "number") return false
  return isRecord(value.clientState)
}

const createIdbStorage = (): ReadCacheStorage => {
  const store = createStore(READ_CACHE_DB, READ_CACHE_STORE)
  return {
    load: () => get<unknown>(READ_CACHE_KEY, store),
    save: (value) => set(READ_CACHE_KEY, value, store),
    remove: () => del(READ_CACHE_KEY, store),
  }
}

const serializedBytes = (value: unknown): number =>
  new TextEncoder().encode(JSON.stringify(value)).byteLength

const capEnvelope = (envelope: ReadCacheEnvelope): ReadCacheEnvelope | null => {
  const queries = [...envelope.clientState.queries]
  if (queries.length === 0) return null
  queries.sort((left, right) => left.state.dataUpdatedAt - right.state.dataUpdatedAt)
  while (queries.length > 0) {
    const candidate: ReadCacheEnvelope = {
      ...envelope,
      clientState: { ...envelope.clientState, queries },
    }
    if (serializedBytes(candidate) <= READ_CACHE_CAP_BYTES) return candidate
    queries.shift()
  }
  return null
}

export const createReadCache = (options: ReadCacheOptions = {}): ReadCache => {
  const storage = options.storage ?? createIdbStorage()
  const now = options.now ?? Date.now
  let enabled = true
  let ownerId: string | null = null
  let unsubscribe: (() => void) | null = null

  const markerStore = (): Storage | null => {
    try {
      return typeof window === "undefined" ? null : window.localStorage
    } catch {
      return null
    }
  }

  const readVoided = (): boolean => {
    try {
      return markerStore()?.getItem(READ_CACHE_VOIDED_KEY) === "1"
    } catch {
      return false
    }
  }

  const markVoided = (): void => {
    try {
      markerStore()?.setItem(READ_CACHE_VOIDED_KEY, "1")
    } catch {
      return
    }
  }

  const clearVoided = (): void => {
    try {
      markerStore()?.removeItem(READ_CACHE_VOIDED_KEY)
    } catch {
      return
    }
  }

  const dehydrateOptions = {
    shouldDehydrateQuery: (query: { state: { status: string }; queryKey: readonly unknown[] }) =>
      query.state.status === "success" && isPersistedQueryKey(query.queryKey),
  }

  const persister: Persister = {
    persistClient: async (client) => {
      if (!enabled || ownerId === null) return
      const capped = capEnvelope({ ...client, ownerId, createdAt: now() })
      if (capped === null) return
      await storage.save(capped)
    },
    restoreClient: async () => {
      const raw = await storage.load()
      return isEnvelope(raw) ? raw : undefined
    },
    removeClient: () => storage.remove(),
  }

  const stop = (): void => {
    unsubscribe?.()
    unsubscribe = null
  }

  const loadEnvelope = async (): Promise<ReadCacheEnvelope | undefined> => {
    let raw: unknown
    try {
      raw = await storage.load()
    } catch {
      return undefined
    }
    if (raw === undefined || raw === null) return undefined
    if (isEnvelope(raw)) return raw
    try {
      await storage.remove()
    } catch {
      return undefined
    }
    return undefined
  }

  const start = (queryClient: QueryClient): (() => void) => {
    stop()
    if (!enabled) return stop
    unsubscribe = persistQueryClientSubscribe({
      queryClient,
      persister,
      buster: READ_CACHE_BUSTER,
      dehydrateOptions,
    })
    return stop
  }

  const persist = async (queryClient: QueryClient): Promise<void> => {
    if (!enabled) return
    await persistQueryClientSave({
      queryClient,
      persister,
      buster: READ_CACHE_BUSTER,
      dehydrateOptions,
    })
  }

  const discard = async (): Promise<void> => {
    unsubscribe?.()
    unsubscribe = null
    await storage.remove()
  }

  const clear = async (): Promise<void> => {
    markVoided()
    enabled = false
    stop()
    await storage.remove()
    clearVoided()
  }

  const disable = (): void => {
    enabled = false
    stop()
  }

  const restore = async (
    queryClient: QueryClient,
    restoreOptions: { resolveOwner: ResolveOwner },
  ): Promise<boolean> => {
    if (readVoided()) {
      try {
        await storage.remove()
      } catch {
        return false
      }
      clearVoided()
      return false
    }
    const envelope = await loadEnvelope()
    if (envelope === undefined) {
      try {
        ownerId = await restoreOptions.resolveOwner()
      } catch {
        ownerId = null
      }
      return false
    }
    if (
      envelope.buster !== READ_CACHE_BUSTER ||
      now() - envelope.timestamp > READ_CACHE_TTL_MS
    ) {
      await discard()
      return false
    }
    let resolved: string
    try {
      resolved = await restoreOptions.resolveOwner()
    } catch (error) {
      if (isAuthRequiredError(error)) {
        await clear()
        return false
      }
      ownerId = envelope.ownerId
      hydrate(queryClient, envelope.clientState)
      return true
    }
    if (resolved !== envelope.ownerId) {
      await discard()
      return false
    }
    ownerId = envelope.ownerId
    hydrate(queryClient, envelope.clientState)
    return true
  }

  return {
    restore,
    start,
    persist,
    clear,
    discard,
    disable,
    isVoided: readVoided,
  }
}

export const readCache = createReadCache()
