import { QueryClient } from "@tanstack/react-query"
import { afterEach, describe, expect, it, vi } from "vitest"
import { READ_CACHE_BUSTER, READ_CACHE_VOIDED_KEY, READ_CACHE_TTL_MS } from "./cacheNames"
import { createReadCache } from "./readCache"
import type { ReadCacheEnvelope, ReadCacheStorage } from "./readCache"

type FakeStorage = ReadCacheStorage & {
  seed: (value: unknown) => void
  peek: () => unknown
  failRemove: (count: number) => void
}

const createStorage = (): FakeStorage => {
  let value: unknown
  let failures = 0
  return {
    load: async () => value,
    save: async (next) => {
      value = next
    },
    remove: async () => {
      if (failures > 0) {
        failures -= 1
        throw new Error("remove failed")
      }
      value = undefined
    },
    seed: (next) => {
      value = next
    },
    peek: () => value,
    failRemove: (count) => {
      failures = count
    },
  }
}

const clientWith = (): QueryClient => new QueryClient()

const seedData = (client: QueryClient): void => {
  client.setQueryData(["me"], { id: "user-a", name: "Ada" })
  client.setQueryData(["me", "context"], { user: { id: "user-a" }, projects: [] })
  client.setQueryData(["today", "alpha"], { project: { key: "alpha" } })
  client.setQueryData(["intents", "search", {}], { items: [] })
  client.setQueryData(["intents", "detail", "x"], { secret: true })
  client.setQueryData(["intents", "spec", "x"], { secret: true })
  client.setQueryData(["intents", "evidence", "x"], { secret: true })
  client.setQueryData(["intents", "messages", "x"], { secret: true })
  client.setQueryData(["intents", "overview", "x"], { secret: true })
  client.setQueryData(["intents", "versions", "x"], { secret: true })
  client.setQueryData(["projects", "members", "x"], { secret: true })
  client.setQueryData(["memory", "intent", "x"], { secret: true })
  client.setQueryData(["search", "x"], { secret: true })
  client.setQueryData(["settings"], { secret: true })
}

const persistedKeys = (storage: FakeStorage): string[] => {
  const envelope = storage.peek() as ReadCacheEnvelope
  return envelope.clientState.queries.map((query) => JSON.stringify(query.queryKey))
}

const serializedBytes = (value: unknown): number =>
  new TextEncoder().encode(JSON.stringify(value)).byteLength

afterEach(() => {
  window.localStorage.clear()
  vi.restoreAllMocks()
})

describe("persisted read cache", () => {
  it("restores only fresh allow-listed queries within the size cap", async () => {
    const storage = createStorage()
    const cache = createReadCache({ storage })
    const writer = clientWith()
    await cache.restore(writer, { resolveOwner: async () => "user-a" })
    seedData(writer)
    await cache.persist(writer)

    const keys = persistedKeys(storage)
    expect(keys).toContain(JSON.stringify(["me"]))
    expect(keys).toContain(JSON.stringify(["today", "alpha"]))
    expect(keys).toContain(JSON.stringify(["intents", "search", {}]))
    expect(keys).not.toContain(JSON.stringify(["intents", "detail", "x"]))

    const reader = clientWith()
    const restored = await cache.restore(reader, { resolveOwner: async () => "user-a" })
    expect(restored).toBe(true)
    expect(reader.getQueryData(["today", "alpha"])).toEqual({ project: { key: "alpha" } })

    const stale = clientWith()
    const oldEnvelope: ReadCacheEnvelope = {
      ...(storage.peek() as ReadCacheEnvelope),
      timestamp: Date.now() - READ_CACHE_TTL_MS - 1,
    }
    storage.seed(oldEnvelope)
    expect(await cache.restore(stale, { resolveOwner: async () => "user-a" })).toBe(false)
    expect(storage.peek()).toBeUndefined()
    expect(READ_CACHE_TTL_MS).toBe(604800000)

    const bigStorage = createStorage()
    const bigCache = createReadCache({ storage: bigStorage })
    const big = clientWith()
    await bigCache.restore(big, { resolveOwner: async () => "user-a" })
    const chunk = "x".repeat(1_200_000)
    big.setQueryData(["today", "old"], { chunk }, { updatedAt: 1 })
    big.setQueryData(["today", "two"], { chunk }, { updatedAt: 2 })
    big.setQueryData(["today", "three"], { chunk }, { updatedAt: 3 })
    big.setQueryData(["today", "four"], { chunk }, { updatedAt: 4 })
    await bigCache.persist(big)
    const envelope = bigStorage.peek() as ReadCacheEnvelope
    expect(serializedBytes(envelope)).toBeLessThanOrEqual(4194304)
    const bigKeys = envelope.clientState.queries.map((query) => JSON.stringify(query.queryKey))
    expect(bigKeys).not.toContain(JSON.stringify(["today", "old"]))
    expect(bigKeys.length).toBeGreaterThan(0)

    const cyrillicStorage = createStorage()
    const cyrillicCache = createReadCache({ storage: cyrillicStorage })
    const cyrillic = clientWith()
    await cyrillicCache.restore(cyrillic, { resolveOwner: async () => "user-a" })
    const cyrillicChunk = "ж".repeat(2_200_000)
    cyrillic.setQueryData(["today", "cyrillic"], { chunk: cyrillicChunk })
    expect(JSON.stringify({ chunk: cyrillicChunk }).length).toBeLessThan(4194304)
    await cyrillicCache.persist(cyrillic)
    expect(cyrillicStorage.peek()).toBeUndefined()
  })

  it("does not persist intent detail, spec, evidence or member queries", async () => {
    const storage = createStorage()
    const cache = createReadCache({ storage })
    const client = clientWith()
    await cache.restore(client, { resolveOwner: async () => "user-a" })
    seedData(client)
    await cache.persist(client)

    const keys = persistedKeys(storage)
    for (const key of [
      ["intents", "detail", "x"],
      ["intents", "spec", "x"],
      ["intents", "evidence", "x"],
      ["intents", "messages", "x"],
      ["intents", "overview", "x"],
      ["intents", "versions", "x"],
      ["projects", "members", "x"],
      ["memory", "intent", "x"],
      ["search", "x"],
      ["settings"],
    ]) {
      expect(keys).not.toContain(JSON.stringify(key))
    }
  })

  it("discards a snapshot written by another account and keeps the same-owner snapshot", async () => {
    const storage = createStorage()
    const foreign = createReadCache({ storage })
    const writer = clientWith()
    await foreign.restore(writer, { resolveOwner: async () => "user-a" })
    writer.setQueryData(["today", "alpha"], { project: { key: "alpha" } })
    await foreign.persist(writer)

    const reader = clientWith()
    const restored = await foreign.restore(reader, { resolveOwner: async () => "user-b" })
    expect(restored).toBe(false)
    expect(storage.peek()).toBeUndefined()
    expect(reader.getQueryData(["today", "alpha"])).toBeUndefined()
    expect(window.localStorage.getItem(READ_CACHE_VOIDED_KEY)).toBeNull()

    await foreign.restore(writer, { resolveOwner: async () => "user-b" })
    storage.seed({
      buster: READ_CACHE_BUSTER,
      ownerId: "user-b",
      createdAt: Date.now(),
      timestamp: Date.now(),
      clientState: {
        mutations: [],
        queries: [
          {
            queryKey: ["today", "alpha"],
            queryHash: '["today","alpha"]',
            state: {
              data: { project: { key: "alpha" } },
              dataUpdatedAt: Date.now(),
              error: null,
              errorUpdatedAt: 0,
              fetchFailureCount: 0,
              fetchFailureReason: null,
              fetchMeta: null,
              isInvalidated: false,
              status: "success",
              fetchStatus: "idle",
            },
          },
        ],
      },
    })
    const sameOwner = clientWith()
    expect(
      await foreign.restore(sameOwner, { resolveOwner: async () => "user-b" }),
    ).toBe(true)
    expect(sameOwner.getQueryData(["today", "alpha"])).toEqual({ project: { key: "alpha" } })
  })

  it("discards the pre-release v1 envelope and restores the current buster", async () => {
    expect(READ_CACHE_BUSTER).toBe("intentra-pwa-v2")
    const storage = createStorage()
    const cache = createReadCache({ storage })
    const seed = (buster: string): void => {
      storage.seed({
        buster,
        ownerId: "user-a",
        createdAt: Date.now(),
        timestamp: Date.now(),
        clientState: {
          mutations: [],
          queries: [
            {
              queryKey: ["today", "alpha"],
              queryHash: '["today","alpha"]',
              state: {
                data: { project: { key: "alpha" } },
                dataUpdatedAt: Date.now(),
                error: null,
                errorUpdatedAt: 0,
                fetchFailureCount: 0,
                fetchFailureReason: null,
                fetchMeta: null,
                isInvalidated: false,
                status: "success",
                fetchStatus: "idle",
              },
            },
          ],
        },
      })
    }

    seed("intentra-pwa-v1")
    const v1Client = clientWith()
    expect(await cache.restore(v1Client, { resolveOwner: async () => "user-a" })).toBe(false)
    expect(storage.peek()).toBeUndefined()
    expect(v1Client.getQueryData(["today", "alpha"])).toBeUndefined()

    seed(READ_CACHE_BUSTER)
    const currentClient = clientWith()
    expect(await cache.restore(currentClient, { resolveOwner: async () => "user-a" })).toBe(true)
    expect(currentClient.getQueryData(["today", "alpha"])).toEqual({
      project: { key: "alpha" },
    })
  })

  it("disables persistence after the read cache is cleared", async () => {
    const storage = createStorage()
    const cache = createReadCache({ storage })
    const client = clientWith()
    await cache.restore(client, { resolveOwner: async () => "user-a" })
    client.setQueryData(["today", "alpha"], { project: { key: "alpha" } })
    await cache.persist(client)
    expect(storage.peek()).toBeDefined()

    await cache.clear()
    expect(storage.peek()).toBeUndefined()
    expect(cache.isVoided()).toBe(false)
    expect(window.localStorage.getItem(READ_CACHE_VOIDED_KEY)).toBeNull()

    client.setQueryData(["today", "beta"], { project: { key: "beta" } })
    await cache.persist(client)
    expect(storage.peek()).toBeUndefined()
  })

  it("refuses to restore a snapshot voided by an interrupted sign-out", async () => {
    const storage = createStorage()
    const cache = createReadCache({ storage })
    const writer = clientWith()
    await cache.restore(writer, { resolveOwner: async () => "user-a" })
    writer.setQueryData(["today", "alpha"], { project: { key: "alpha" } })
    await cache.persist(writer)

    storage.failRemove(1)
    await expect(cache.clear()).rejects.toThrow("remove failed")
    expect(window.localStorage.getItem(READ_CACHE_VOIDED_KEY)).toBe("1")

    const reader = clientWith()
    expect(await cache.restore(reader, { resolveOwner: async () => "user-a" })).toBe(false)
    expect(reader.getQueryData(["today", "alpha"])).toBeUndefined()
    expect(window.localStorage.getItem(READ_CACHE_VOIDED_KEY)).toBeNull()
  })
})
