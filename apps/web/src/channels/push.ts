import type { PushSubscriptionInput } from "@intentra/contracts"

export type PushPermissionState = NotificationPermission | "unsupported"

export type PushSubscriptionDetails = Pick<PushSubscriptionInput, "endpoint" | "keys">

const CHANNEL_WORKER_URL = "/sw.js"

let channelWorkerRegistration: Promise<ServiceWorkerRegistration> | null = null

const serviceWorkerAvailable = (): boolean =>
  typeof navigator !== "undefined" && "serviceWorker" in navigator

const channelWorkerRequested = (): boolean => {
  if (import.meta.env.PROD) return true
  if (typeof window === "undefined") return false
  return new URLSearchParams(window.location.search).get("sw") === "1"
}

export const registerChannelWorker = async (): Promise<void> => {
  if (!channelWorkerRequested()) return
  if (!serviceWorkerAvailable()) return
  if (channelWorkerRegistration === null) {
    channelWorkerRegistration = navigator.serviceWorker.register(CHANNEL_WORKER_URL)
  }
  try {
    await channelWorkerRegistration
  } catch {
    channelWorkerRegistration = null
  }
}

export const revokeChannelPush = async (): Promise<void> => {
  if (!serviceWorkerAvailable()) return
  try {
    const registration = await navigator.serviceWorker.getRegistration(CHANNEL_WORKER_URL)
    if (registration === undefined) return
    const subscription = await registration.pushManager.getSubscription()
    if (subscription === null) return
    await subscription.unsubscribe()
  } catch {
    return
  }
}

export const pushPermission = (): PushPermissionState => {
  if (typeof Notification === "undefined") return "unsupported"
  return Notification.permission
}

export const requestPushPermission = async (): Promise<PushPermissionState> => {
  if (typeof Notification === "undefined") return "unsupported"
  try {
    return await Notification.requestPermission()
  } catch {
    return "default"
  }
}

const urlBase64ToUint8Array = (value: string): Uint8Array<ArrayBuffer> => {
  const padding = "=".repeat((4 - (value.length % 4)) % 4)
  const normalized = `${value}${padding}`.replace(/-/g, "+").replace(/_/g, "/")
  const decoded = atob(normalized)
  const bytes = new Uint8Array(new ArrayBuffer(decoded.length))
  for (let index = 0; index < decoded.length; index += 1) {
    bytes[index] = decoded.charCodeAt(index)
  }
  return bytes
}

const toPushSubscriptionDetails = (subscription: PushSubscription): PushSubscriptionDetails => {
  const json = subscription.toJSON()
  const keys = json.keys
  if (json.endpoint === undefined || keys?.p256dh === undefined || keys.auth === undefined) {
    throw new Error("invalid_push_subscription")
  }
  return {
    endpoint: json.endpoint,
    keys: { p256dh: keys.p256dh, auth: keys.auth },
  }
}

export const subscribeChannelPush = async (publicKey: string): Promise<PushSubscriptionDetails> => {
  if (!serviceWorkerAvailable()) throw new Error("push_unsupported")
  const registration = await navigator.serviceWorker.ready
  const existing = await registration.pushManager.getSubscription()
  if (existing !== null) return toPushSubscriptionDetails(existing)
  const applicationServerKey = urlBase64ToUint8Array(publicKey)
  if (applicationServerKey.length !== 65) throw new Error("invalid_vapid_key")
  const subscription = await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey,
  })
  return toPushSubscriptionDetails(subscription)
}
