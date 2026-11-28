import { afterEach, describe, expect, it, vi } from "vitest"
import {
  registerChannelWorker,
  revokeChannelPush,
  subscribeChannelPush,
} from "./push"

const setServiceWorker = (value: unknown): void => {
  Object.defineProperty(navigator, "serviceWorker", { configurable: true, value })
}

const fakeSubscription = (endpoint: string, unsubscribe: () => Promise<boolean>) =>
  ({
    endpoint,
    toJSON: () => ({ endpoint, keys: { p256dh: "p256dh-value", auth: "auth-value" } }),
    unsubscribe,
  }) as unknown as PushSubscription

afterEach(() => {
  Reflect.deleteProperty(navigator, "serviceWorker")
  window.history.replaceState(null, "", "/")
  vi.restoreAllMocks()
})

describe("channel push helper", () => {
  it("registers the worker once only when the sw flag is present", async () => {
    const register = vi.fn(async () => ({ scope: "/" }))
    setServiceWorker({ register })

    window.history.replaceState(null, "", "/today")
    await registerChannelWorker()
    expect(register).not.toHaveBeenCalled()

    window.history.replaceState(null, "", "/today?sw=1")
    await registerChannelWorker()
    await registerChannelWorker()
    expect(register).toHaveBeenCalledTimes(1)
    expect(register).toHaveBeenCalledWith("/sw.js")
  })

  it("unsubscribes the browser push on sign-out", async () => {
    const unsubscribe = vi.fn(async () => true)
    const getRegistration = vi.fn(async () => ({
      pushManager: {
        getSubscription: async () => fakeSubscription("https://fcm.googleapis.com/x", unsubscribe),
      },
    }))
    setServiceWorker({ getRegistration })

    await revokeChannelPush()

    expect(getRegistration).toHaveBeenCalledWith("/sw.js")
    expect(unsubscribe).toHaveBeenCalledTimes(1)
  })

  it("swallows an unsubscribe rejection during sign-out", async () => {
    const unsubscribe = vi.fn(async () => {
      throw new Error("unsubscribe failed")
    })
    setServiceWorker({
      getRegistration: async () => ({
        pushManager: {
          getSubscription: async () =>
            fakeSubscription("https://fcm.googleapis.com/x", unsubscribe),
        },
      }),
    })

    await expect(revokeChannelPush()).resolves.toBeUndefined()
    expect(unsubscribe).toHaveBeenCalledTimes(1)
  })

  it("subscribes with a 65-byte application server key", async () => {
    const endpoint = "https://fcm.googleapis.com/fcm/send/subscribed"
    const subscription = fakeSubscription(endpoint, async () => true)
    const subscribe = vi.fn(async (_options: PushSubscriptionOptionsInit) => subscription)
    setServiceWorker({
      ready: Promise.resolve({
        pushManager: {
          getSubscription: async () => null,
          subscribe,
        },
      }),
    })

    const publicKey = Buffer.from(new Uint8Array(65).fill(1)).toString("base64url")
    const details = await subscribeChannelPush(publicKey)

    expect(details).toEqual({
      endpoint,
      keys: { p256dh: "p256dh-value", auth: "auth-value" },
    })
    expect(subscribe).toHaveBeenCalledTimes(1)
    const options = subscribe.mock.calls[0]?.[0]
    expect(options?.userVisibleOnly).toBe(true)
    const applicationServerKey = options?.applicationServerKey
    expect(applicationServerKey).toBeInstanceOf(Uint8Array)
    if (!(applicationServerKey instanceof Uint8Array)) throw new Error("expected a key buffer")
    expect(applicationServerKey).toHaveLength(65)
  })
})
