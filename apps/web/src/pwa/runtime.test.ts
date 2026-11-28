import { afterEach, describe, expect, it, vi } from "vitest"
import { clearRuntimeCaches } from "./runtime"

type FakeCaches = {
  store: Map<string, string>
  deletes: string[]
  keys: () => Promise<string[]>
  delete: (name: string) => Promise<boolean>
}

const createCaches = (names: ReadonlyArray<string>): FakeCaches => {
  const store = new Map(names.map((name) => [name, name]))
  const deletes: string[] = []
  return {
    store,
    deletes,
    keys: async () => [...store.keys()],
    delete: async (name) => {
      deletes.push(name)
      return store.delete(name)
    },
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe("pwa runtime caches", () => {
  it("deletes only the runtime caches and keeps the precache", async () => {
    const fakeCaches = createCaches([
      "intentra-runtime-abc123",
      "intentra-runtime-old",
      "intentra-precache-abc123",
      "unrelated-cache",
    ])
    vi.stubGlobal("caches", fakeCaches)

    await clearRuntimeCaches()

    expect(fakeCaches.deletes).toEqual(["intentra-runtime-abc123", "intentra-runtime-old"])
    expect([...fakeCaches.store.keys()]).toEqual(["intentra-precache-abc123", "unrelated-cache"])
  })
})
