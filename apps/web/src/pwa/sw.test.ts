import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { afterEach, describe, expect, it, vi } from "vitest"

type Listener = (event: unknown) => void

type Pending = { pending?: Promise<unknown> }

const PRECACHE = ["/index.html", "/offline.html"]

const workerSource = (buildId: string): string => {
  const source = readFileSync(resolve(process.cwd(), "public/sw.js"), "utf8")
  return source
    .replace("/* __PRECACHE__ */ []", JSON.stringify(PRECACHE))
    .replace('/* __BUILD_ID__ */ "dev"', JSON.stringify(buildId))
}

const keyOf = (key: string | Request): string => (typeof key === "string" ? key : key.url)

type CacheLike = {
  store: Map<string, Response>
  puts: Array<string | Request>
  put: (key: string | Request, value: Response) => Promise<void>
  match: (key: string | Request) => Promise<Response | undefined>
  addAll: (urls: string[]) => Promise<void>
}

const createCache = (): CacheLike => {
  const store = new Map<string, Response>()
  const puts: Array<string | Request> = []
  return {
    store,
    puts,
    put: async (key, value) => {
      puts.push(key)
      store.set(keyOf(key), value)
    },
    match: async (key) => store.get(keyOf(key)),
    addAll: async (urls) => {
      for (const url of urls) store.set(url, new Response(`precached ${url}`))
    },
  }
}

type CachesLike = {
  map: Map<string, CacheLike>
  open: (name: string) => Promise<CacheLike>
  keys: () => Promise<string[]>
  delete: (name: string) => Promise<boolean>
}

const createCaches = (): CachesLike => {
  const map = new Map<string, CacheLike>()
  return {
    map,
    open: async (name) => {
      const existing = map.get(name)
      if (existing !== undefined) return existing
      const created = createCache()
      map.set(name, created)
      return created
    },
    keys: async () => [...map.keys()],
    delete: async (name) => map.delete(name),
  }
}

type SubscriptionJson = {
  endpoint: string
  keys: { p256dh: string; auth: string }
}

const createScope = () => {
  const listeners = new Map<string, Listener>()
  const skipWaiting = vi.fn(async () => undefined)
  const claim = vi.fn(async () => undefined)
  const subscribe = vi.fn(
    async (_options: { userVisibleOnly: boolean; applicationServerKey: Uint8Array }) => ({
      toJSON: (): SubscriptionJson => ({
        endpoint: "https://push.example/sub",
        keys: { p256dh: "p256dh", auth: "auth" },
      }),
    }),
  )
  const scope = {
    addEventListener: (type: string, listener: Listener) => {
      listeners.set(type, listener)
    },
    location: { origin: "https://intentra.example.com" },
    skipWaiting,
    clients: { claim },
    registration: { pushManager: { subscribe } },
  }
  new Function("self", workerSource("abc123"))(scope)
  return { listeners, skipWaiting, claim, subscribe }
}

const request = (path: string, mode: RequestMode): Request =>
  ({
    url: `https://intentra.example.com${path}`,
    method: "GET",
    mode,
  }) as unknown as Request

const dispatch = (listeners: Map<string, Listener>, type: string, event: unknown): void => {
  const listener = listeners.get(type)
  if (listener === undefined) throw new Error(`no ${type} listener`)
  listener(event)
}

const fetchEvent = (input: Request, capture: Pending) => ({
  request: input,
  respondWith: (promise: Promise<unknown>) => {
    capture.pending = promise
  },
})

const waitUntilEvent = (data: unknown, capture: Pending) => ({
  data,
  waitUntil: (promise: Promise<unknown>) => {
    capture.pending = promise
  },
})

const awaitPending = async (capture: Pending): Promise<Response> => {
  expect(capture.pending).toBeDefined()
  return (await capture.pending) as Response
}

const offlinePage = (): string =>
  readFileSync(resolve(process.cwd(), "public/offline.html"), "utf8")

afterEach(() => {
  vi.unstubAllGlobals()
})

describe("offline service worker", () => {
  it("serves the cached shell and the offline page for failed navigations", async () => {
    const caches = createCaches()
    vi.stubGlobal("caches", caches)
    const fetchMock = vi.fn(async () => {
      throw new Error("offline")
    })
    vi.stubGlobal("fetch", fetchMock)
    const { listeners } = createScope()
    const cache = await caches.open("intentra-precache-abc123")
    await cache.addAll(PRECACHE)
    cache.store.set(
      "/offline.html",
      new Response(offlinePage(), {
        status: 200,
        headers: { "content-type": "text/html; charset=utf-8" },
      }),
    )

    const shell: Pending = {}
    dispatch(listeners, "fetch", fetchEvent(request("/today", "navigate"), shell))
    const shellResponse = await awaitPending(shell)
    expect(await shellResponse.text()).toContain("precached /index.html")

    cache.store.delete("/index.html")
    const offline: Pending = {}
    dispatch(listeners, "fetch", fetchEvent(request("/today", "navigate"), offline))
    const offlineResponse = await awaitPending(offline)
    expect(await offlineResponse.text()).toContain("Нет связи")
  })

  it("stores a successful same-origin document as the shell", async () => {
    const caches = createCaches()
    vi.stubGlobal("caches", caches)
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response("<!doctype html><html><body>fresh</body></html>", {
            status: 200,
            headers: { "content-type": "text/html; charset=utf-8" },
          }),
      ),
    )
    const { listeners } = createScope()

    const capture: Pending = {}
    dispatch(listeners, "fetch", fetchEvent(request("/today", "navigate"), capture))
    const response = await awaitPending(capture)
    expect(response.status).toBe(200)
    const cache = await caches.open("intentra-precache-abc123")
    expect(cache.store.has("/index.html")).toBe(true)
  })

  it("never caches a non-document navigation as the shell", async () => {
    const caches = createCaches()
    vi.stubGlobal("caches", caches)
    const fetchMock = vi.fn(async (input: Request) => {
      const url = new URL(input.url)
      if (url.pathname === "/healthz") {
        return new Response("ok", {
          status: 200,
          headers: { "content-type": "application/octet-stream" },
        })
      }
      if (url.pathname === "/favicon.svg") {
        return new Response("<svg />", {
          status: 200,
          headers: { "content-type": "image/svg+xml" },
        })
      }
      if (url.pathname === "/offline.html") {
        return new Response("<!doctype html><html><body>offline</body></html>", {
          status: 200,
          headers: { "content-type": "text/html; charset=utf-8" },
        })
      }
      return new Response("missing", {
        status: 404,
        headers: { "content-type": "text/html" },
      })
    })
    vi.stubGlobal("fetch", fetchMock)
    const { listeners } = createScope()

    const health: Pending = {}
    dispatch(listeners, "fetch", fetchEvent(request("/healthz", "navigate"), health))
    expect((await awaitPending(health)).status).toBe(200)

    const offlineNavigation: Pending = {}
    dispatch(listeners, "fetch", fetchEvent(request("/offline.html", "navigate"), offlineNavigation))
    expect(await (await awaitPending(offlineNavigation)).text()).toContain("offline")

    const favicon: Pending = {}
    dispatch(listeners, "fetch", fetchEvent(request("/favicon.svg", "no-cors"), favicon))
    expect((await awaitPending(favicon)).status).toBe(200)

    const missing: Pending = {}
    dispatch(listeners, "fetch", fetchEvent(request("/assets/missing.js", "no-cors"), missing))
    expect((await awaitPending(missing)).status).toBe(404)

    const precache = await caches.open("intentra-precache-abc123")
    expect(precache.puts).not.toContain("/index.html")
    const runtime = await caches.open("intentra-runtime-abc123")
    expect(runtime.puts).toHaveLength(0)
  })

  it("serves precached assets, fonts and manifest before the runtime cache", async () => {
    const caches = createCaches()
    vi.stubGlobal("caches", caches)
    const fetchMock = vi.fn(async () => new Response("network"))
    vi.stubGlobal("fetch", fetchMock)
    const { listeners } = createScope()

    const precache = await caches.open("intentra-precache-abc123")
    precache.store.set(
      "https://intentra.example.com/assets/index-abc.js",
      new Response("precached asset"),
    )
    precache.store.set(
      "https://intentra.example.com/fonts/inter-latin.woff2",
      new Response("precached font"),
    )
    precache.store.set(
      "https://intentra.example.com/manifest.webmanifest",
      new Response("precached manifest"),
    )

    const cases = [
      ["/assets/index-abc.js", "precached asset"],
      ["/fonts/inter-latin.woff2", "precached font"],
      ["/manifest.webmanifest", "precached manifest"],
    ] as const
    for (const [path, body] of cases) {
      const capture: Pending = {}
      dispatch(listeners, "fetch", fetchEvent(request(path, "no-cors"), capture))
      expect(await (await awaitPending(capture)).text(), path).toBe(body)
    }
    expect(fetchMock).not.toHaveBeenCalled()
    const runtime = await caches.open("intentra-runtime-abc123")
    expect(runtime.puts).toHaveLength(0)
  })

  it("never caches API or cross-origin requests and keeps a runtime asset cache", async () => {
    const caches = createCaches()
    vi.stubGlobal("caches", caches)
    const assetFetch = vi.fn(
      async () =>
        new Response("asset", {
          status: 200,
          headers: { "content-type": "application/javascript" },
        }),
    )
    vi.stubGlobal("fetch", assetFetch)
    const { listeners } = createScope()

    const api: Pending = {}
    dispatch(listeners, "fetch", fetchEvent(request("/api/today", "cors"), api))
    expect(api.pending).toBeUndefined()

    const crossOrigin = {
      url: "https://cdn.example/icon.png",
      method: "GET",
      mode: "no-cors",
    } as unknown as Request
    const cross: Pending = {}
    dispatch(listeners, "fetch", fetchEvent(crossOrigin, cross))
    expect(cross.pending).toBeUndefined()

    const first: Pending = {}
    dispatch(listeners, "fetch", fetchEvent(request("/assets/lazy-def456.js", "no-cors"), first))
    expect(await (await awaitPending(first)).text()).toBe("asset")

    const second: Pending = {}
    dispatch(listeners, "fetch", fetchEvent(request("/assets/lazy-def456.js", "no-cors"), second))
    expect(await (await awaitPending(second)).text()).toBe("asset")
    expect(assetFetch).toHaveBeenCalledTimes(1)

    const runtime = await caches.open("intentra-runtime-abc123")
    expect(runtime.store.has("https://intentra.example.com/assets/lazy-def456.js")).toBe(true)
  })

  it("activates on SKIP_WAITING and deletes stale caches", async () => {
    const caches = createCaches()
    vi.stubGlobal("caches", caches)
    await caches.open("intentra-precache-old")
    await caches.open("intentra-precache-abc123")
    await caches.open("intentra-runtime-abc123")
    await caches.open("other-cache")
    const { listeners, skipWaiting, claim } = createScope()

    const message: Pending = {}
    dispatch(listeners, "message", waitUntilEvent({ type: "SKIP_WAITING" }, message))
    await message.pending
    expect(skipWaiting).toHaveBeenCalledTimes(1)

    const activate = { waitUntil: (promise: Promise<unknown>) => void (activate.pending = promise) } as {
      waitUntil: (promise: Promise<unknown>) => void
      pending?: Promise<unknown>
    }
    dispatch(listeners, "activate", activate)
    await activate.pending

    expect(await caches.keys()).toEqual([
      "intentra-precache-abc123",
      "intentra-runtime-abc123",
      "other-cache",
    ])
    expect(claim).toHaveBeenCalledTimes(1)
  })

  it("resubscribes on pushsubscriptionchange and stays quiet without a session", async () => {
    vi.stubGlobal("caches", createCaches())
    const fetchMock = vi.fn(
      async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
        const url = new URL(String(input), "https://intentra.example.com")
        if (url.pathname === "/api/channels" && init?.method === undefined) {
          return new Response(JSON.stringify({ push: { publicKey: "BPublicKey" } }), {
            status: 200,
            headers: { "content-type": "application/json" },
          })
        }
        return new Response("{}", { status: 200 })
      },
    )
    vi.stubGlobal("fetch", fetchMock)
    const first = createScope()

    const subscribed: Pending = {}
    dispatch(first.listeners, "pushsubscriptionchange", waitUntilEvent({}, subscribed))
    await subscribed.pending

    expect(first.subscribe).toHaveBeenCalledWith({
      userVisibleOnly: true,
      applicationServerKey: expect.anything(),
    })
    const postCall = fetchMock.mock.calls.find(([, init]) => init?.method === "POST")
    expect(postCall).toBeDefined()
    expect(postCall?.[1]?.credentials).toBe("include")
    const body = JSON.parse(String(postCall?.[1]?.body))
    expect(body).toEqual({
      endpoint: "https://push.example/sub",
      keys: { p256dh: "p256dh", auth: "auth" },
    })

    fetchMock.mockReset()
    fetchMock.mockResolvedValue(new Response("", { status: 401 }))
    const expired = createScope()
    const quiet: Pending = {}
    dispatch(expired.listeners, "pushsubscriptionchange", waitUntilEvent({}, quiet))
    await quiet.pending
    expect(expired.subscribe).not.toHaveBeenCalled()

    fetchMock.mockReset()
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ push: {} }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    )
    const noKey = createScope()
    const skipped: Pending = {}
    dispatch(noKey.listeners, "pushsubscriptionchange", waitUntilEvent({}, skipped))
    await skipped.pending
    expect(noKey.subscribe).not.toHaveBeenCalled()
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(0)
  })
})
