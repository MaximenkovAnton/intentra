import type { QueryClient } from "@tanstack/react-query"
import { registerChannelWorker } from "../channels/push"
import { RUNTIME_PREFIX, UPDATE_POLL_MS, UPDATE_RELOAD_KEY } from "./cacheNames"
import { startInstallCapture } from "./install"
import type { InstallStore } from "./install"
import { readCache } from "./readCache"
import type { ReadCache } from "./readCache"
import { sessionBus } from "./session"
import type { SessionBus } from "./session"
import { updateManager } from "./updateManager"
import type { UpdateManager } from "./updateManager"

export type PwaRuntimeOptions = {
  queryClient: QueryClient
  onSignOut: () => void
  readCache?: ReadCache
  sessionBus?: SessionBus
  updateManager?: UpdateManager
  install?: () => InstallStore
  intervalMs?: number
}

export type PwaRuntime = {
  stop: () => void
}

export const clearRuntimeCaches = async (): Promise<void> => {
  if (typeof caches === "undefined") return
  const names = await caches.keys()
  await Promise.all(
    names.filter((name) => name.startsWith(RUNTIME_PREFIX)).map((name) => caches.delete(name)),
  )
}

const controllerChange = (manager: UpdateManager): (() => void) => {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return () => undefined
  const listener = (): void => {
    const reloadPending = window.sessionStorage.getItem(UPDATE_RELOAD_KEY) === "1"
    if (reloadPending || manager.getState().status === "updating") window.location.reload()
  }
  navigator.serviceWorker.addEventListener("controllerchange", listener)
  return () => {
    navigator.serviceWorker.removeEventListener("controllerchange", listener)
  }
}

export const startPwaRuntime = (options: PwaRuntimeOptions): PwaRuntime => {
  const cache = options.readCache ?? readCache
  const manager = options.updateManager ?? updateManager
  const bus = options.sessionBus ?? sessionBus
  const install = options.install ?? startInstallCapture
  install()

  const stopPersist = cache.start(options.queryClient)
  const stopSignOut = bus.subscribeSignOut(() => {
    options.queryClient.clear()
    cache.disable()
    void (async () => {
      try {
        await cache.clear()
      } catch {
        return
      } finally {
        options.onSignOut()
      }
    })()
  })

  let stopUpdateWatcher: (() => void) | null = null

  const watchUpdates = async (): Promise<void> => {
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return
    let registration: ServiceWorkerRegistration | null
    try {
      registration = (await navigator.serviceWorker.getRegistration("/sw.js")) ?? null
    } catch {
      return
    }
    if (registration === null) return
    manager.observeRegistration(registration)
    const onUpdateFound = (): void => {
      if (registration !== null) manager.observeRegistration(registration)
    }
    registration.addEventListener("updatefound", onUpdateFound)
    stopUpdateWatcher = () => {
      registration?.removeEventListener("updatefound", onUpdateFound)
    }
  }

  manager.restoreAfterReload()
  void (async () => {
    await registerChannelWorker()
    await watchUpdates()
  })()
  void manager.checkForUpdate()

  const poll = window.setInterval(() => {
    void manager.checkForUpdate()
  }, options.intervalMs ?? UPDATE_POLL_MS)

  const onVisibility = (): void => {
    if (document.visibilityState === "visible") void manager.checkForUpdate()
  }
  const onOnline = (): void => {
    void manager.checkForUpdate()
  }
  const stopController = controllerChange(manager)
  document.addEventListener("visibilitychange", onVisibility)
  window.addEventListener("online", onOnline)

  return {
    stop: () => {
      stopPersist()
      stopSignOut()
      stopController()
      stopUpdateWatcher?.()
      window.clearInterval(poll)
      document.removeEventListener("visibilitychange", onVisibility)
      window.removeEventListener("online", onOnline)
    },
  }
}

