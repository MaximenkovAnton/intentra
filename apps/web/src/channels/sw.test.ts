import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { describe, expect, it, vi } from "vitest"

type EventListener = (event: unknown) => void

type FakeClient = {
  url: string
  focus: () => Promise<unknown>
  navigate: (url: string) => Promise<unknown>
}

type PushEvent = {
  data: { json: () => unknown }
  waitUntil: (promise: Promise<unknown>) => void
}

type ClickEvent = {
  notification: { close: () => void; data: { url: string } }
  waitUntil: (promise: Promise<unknown>) => void
}

const fakeScope = (
  clients: readonly FakeClient[],
  openWindow: (url: string) => Promise<unknown>,
) => {
  const listeners = new Map<string, EventListener>()
  const showNotification = vi.fn(async () => undefined)
  const self = {
    addEventListener: (type: string, listener: EventListener) => {
      listeners.set(type, listener)
    },
    registration: { showNotification },
    clients: {
      matchAll: vi.fn(async () => clients),
      openWindow,
    },
    location: { origin: "https://intentra.example.com" },
  }
  const source = readFileSync(resolve(process.cwd(), "public/sw.js"), "utf8")
  new Function("self", source)(self)
  return { listeners, showNotification, self }
}

const pushEvent = (payload: unknown, capture: { pending?: Promise<unknown> }): PushEvent => ({
  data: { json: () => payload },
  waitUntil: (promise) => {
    capture.pending = promise
  },
})

const clickEvent = (
  url: string,
  close: () => void,
  capture: { pending?: Promise<unknown> },
): ClickEvent => ({
  notification: { close, data: { url } },
  waitUntil: (promise) => {
    capture.pending = promise
  },
})

describe("channel service worker", () => {
  it("shows the privacy-bounded push and opens its deep link", async () => {
    const openWindow = vi.fn(async () => undefined)
    const { listeners, showNotification } = fakeScope([], openWindow)

    const first = { pending: undefined as Promise<unknown> | undefined }
    listeners.get("push")?.(pushEvent(
      {
        kind: "escalation",
        projectName: "Alpha",
        title: "Alpha rollout",
        deepLink: "/intents/00000000-0000-4000-8000-000000000003",
        tag: "intent:00000000-0000-4000-8000-000000000003",
      },
      first,
    ))
    await first.pending
    expect(showNotification).toHaveBeenCalledWith("Alpha rollout", {
      body: "Alpha · Alpha rollout",
      tag: "intent:00000000-0000-4000-8000-000000000003",
      data: {
        kind: "escalation",
        url: "/intents/00000000-0000-4000-8000-000000000003",
      },
    })

    const second = { pending: undefined as Promise<unknown> | undefined }
    listeners.get("push")?.(pushEvent(
      {
        kind: "digest",
        projectName: null,
        title: "Ночные уведомления · 1",
        deepLink: "/notifications",
        body: "Готова приёмка · Alpha · Alpha rollout",
        tag: "digest",
      },
      second,
    ))
    await second.pending
    expect(showNotification).toHaveBeenLastCalledWith("Ночные уведомления · 1", {
      body: "Готова приёмка · Alpha · Alpha rollout",
      tag: "digest",
      data: { kind: "digest", url: "/notifications" },
    })

    const close = vi.fn()
    const click = { pending: undefined as Promise<unknown> | undefined }
    listeners.get("notificationclick")?.(
      clickEvent("/intents/00000000-0000-4000-8000-000000000003", close, click),
    )
    await click.pending
    expect(close).toHaveBeenCalledTimes(1)
    expect(openWindow).toHaveBeenCalledWith("/intents/00000000-0000-4000-8000-000000000003")
  })

  it("focuses a matching client and navigates an existing client when opening is blocked", async () => {
    const focus = vi.fn(async () => undefined)
    const matching = fakeScope(
      [{ url: "https://intentra.example.com/notifications", focus, navigate: vi.fn() }],
      vi.fn(async () => undefined),
    )
    const focused = { pending: undefined as Promise<unknown> | undefined }
    matching.listeners.get("notificationclick")?.(
      clickEvent("/notifications", vi.fn(), focused),
    )
    await focused.pending
    expect(focus).toHaveBeenCalledTimes(1)

    const navigate = vi.fn(async () => undefined)
    const navigateTarget = fakeScope(
      [{ url: "https://intentra.example.com/today", focus: vi.fn(), navigate }],
      vi.fn(async () => {
        throw new Error("blocked")
      }),
    )
    const navigated = { pending: undefined as Promise<unknown> | undefined }
    navigateTarget.listeners.get("notificationclick")?.(
      clickEvent("/intents/abc", vi.fn(), navigated),
    )
    await navigated.pending
    expect(navigate).toHaveBeenCalledWith("/intents/abc")
  })

  it("matches the query string before focusing a runner tab", async () => {
    const sameFocus = vi.fn(async () => undefined)
    const same = fakeScope(
      [{ url: "https://intentra.example.com/runners?runner=abc", focus: sameFocus, navigate: vi.fn() }],
      vi.fn(async () => undefined),
    )
    const sameClick = { pending: undefined as Promise<unknown> | undefined }
    same.listeners.get("notificationclick")?.(
      clickEvent("/runners?runner=abc", vi.fn(), sameClick),
    )
    await sameClick.pending
    expect(sameFocus).toHaveBeenCalledTimes(1)

    const otherFocus = vi.fn(async () => undefined)
    const openWindow = vi.fn(async () => undefined)
    const other = fakeScope(
      [{ url: "https://intentra.example.com/runners?runner=other", focus: otherFocus, navigate: vi.fn() }],
      openWindow,
    )
    const otherClick = { pending: undefined as Promise<unknown> | undefined }
    other.listeners.get("notificationclick")?.(
      clickEvent("/runners?runner=abc", vi.fn(), otherClick),
    )
    await otherClick.pending
    expect(otherFocus).not.toHaveBeenCalled()
    expect(openWindow).toHaveBeenCalledWith("/runners?runner=abc")
  })
})
