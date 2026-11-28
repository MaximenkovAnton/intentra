import { UPDATE_RELOAD_KEY, UPDATE_STORAGE_KEY } from "./cacheNames"
import { isUpdateBlocked } from "./unsavedWork"

export type UpdateStatus = "idle" | "waiting" | "deferred" | "updating"

export type UpdateState = {
  status: UpdateStatus
  dismissed: boolean
}

export type UpdateResult = "deferred" | "updating" | "unavailable"

export type RestorePoint = {
  scrollY: number
  focusId: string | null
}

export type UpdateManager = {
  getState: () => UpdateState
  subscribe: (listener: () => void) => () => void
  noteWaiting: (registration: ServiceWorkerRegistration) => void
  observeRegistration: (registration: ServiceWorkerRegistration) => void
  checkForUpdate: () => Promise<void>
  requestUpdate: () => Promise<UpdateResult>
  dismiss: () => void
  reset: () => void
  restoreAfterReload: () => boolean
}

export type UpdateManagerOptions = {
  getRegistration?: () => Promise<ServiceWorkerRegistration | null>
  storage?: Storage | null
  isBlocked?: () => boolean
  targetWindow?: Window | null
}

const isRestorePoint = (value: unknown): value is RestorePoint => {
  if (typeof value !== "object" || value === null) return false
  if (!("scrollY" in value) || typeof value.scrollY !== "number") return false
  return !("focusId" in value) || value.focusId === null || typeof value.focusId === "string"
}

const defaultRegistration = async (): Promise<ServiceWorkerRegistration | null> => {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return null
  try {
    return (await navigator.serviceWorker.getRegistration("/sw.js")) ?? null
  } catch {
    return null
  }
}

const defaultStorage = (): Storage | null => {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage
  } catch {
    return null
  }
}

const defaultWindow = (): Window | null => (typeof window === "undefined" ? null : window)

const focusElement = (element: HTMLElement): void => {
  if (!element.hasAttribute("tabindex")) element.setAttribute("tabindex", "-1")
  element.focus()
}

export const createUpdateManager = (options: UpdateManagerOptions = {}): UpdateManager => {
  const getRegistration = options.getRegistration ?? defaultRegistration
  const storage = options.storage === undefined ? defaultStorage() : options.storage
  const blocked = options.isBlocked ?? isUpdateBlocked
  const targetWindow = options.targetWindow === undefined ? defaultWindow() : options.targetWindow
  const listeners = new Set<() => void>()
  let state: UpdateState = { status: "idle", dismissed: false }
  let waitingWorker: ServiceWorker | null = null

  const setState = (next: UpdateState): void => {
    state = next
    for (const listener of listeners) listener()
  }

  const noteWaiting = (registration: ServiceWorkerRegistration): void => {
    const waiting = registration.waiting
    if (registration.active === null || waiting === null || waiting.state !== "installed") return
    if (waitingWorker === waiting) return
    waitingWorker = waiting
    waiting.addEventListener(
      "statechange",
      () => {
        if (waiting.state !== "activated" || waitingWorker !== waiting) return
        waitingWorker = null
        if (state.status === "waiting") setState({ status: "idle", dismissed: false })
      },
      { once: true },
    )
    setState({ status: "waiting", dismissed: false })
  }

  const pollWaiting = (registration: ServiceWorkerRegistration): void => {
    let attempts = 0
    const tick = (): void => {
      if (registration.waiting !== null) {
        noteWaiting(registration)
        return
      }
      if (attempts >= 40) return
      attempts += 1
      window.setTimeout(tick, 100)
    }
    tick()
  }

  const observeRegistration = (registration: ServiceWorkerRegistration): void => {
    const installing = registration.installing
    if (installing !== null) {
      installing.addEventListener("statechange", () => {
        pollWaiting(registration)
      })
    }
    pollWaiting(registration)
  }

  const checkForUpdate = async (): Promise<void> => {
    let registration: ServiceWorkerRegistration | null
    try {
      registration = await getRegistration()
      if (registration === null) return
      observeRegistration(registration)
      await registration.update()
    } catch {
      return
    }
    observeRegistration(registration)
  }

  const rememberRestorePoint = (): void => {
    if (targetWindow === null) return
    const active = targetWindow.document.activeElement
    const focusId =
      active !== null && active.id !== undefined && active.id !== "" ? active.id : null
    const point: RestorePoint = { scrollY: targetWindow.scrollY, focusId }
    try {
      storage?.setItem(UPDATE_STORAGE_KEY, JSON.stringify(point))
      storage?.setItem(UPDATE_RELOAD_KEY, "1")
    } catch {
      return
    }
  }

  const ensureWaiting = async (): Promise<void> => {
    try {
      const registration = await getRegistration()
      if (registration === null || registration.active === null) return
      waitingWorker = registration.waiting
    } catch {
      return
    }
  }

  const requestUpdate = async (): Promise<UpdateResult> => {
    await ensureWaiting()
    if (waitingWorker === null) return "unavailable"
    if (blocked()) {
      setState({ status: "deferred", dismissed: false })
      return "deferred"
    }
    rememberRestorePoint()
    waitingWorker.postMessage({ type: "SKIP_WAITING" })
    setState({ status: "updating", dismissed: false })
    return "updating"
  }

  const restoreAfterReload = (): boolean => {
    let marker: string | null = null
    try {
      marker = storage?.getItem(UPDATE_RELOAD_KEY) ?? null
    } catch {
      return false
    }
    if (marker !== "1") return false
    try {
      storage?.removeItem(UPDATE_RELOAD_KEY)
    } catch {
      return false
    }
    let point: RestorePoint | null = null
    try {
      const raw = storage?.getItem(UPDATE_STORAGE_KEY)
      if (raw !== null && raw !== undefined) {
        const parsed: unknown = JSON.parse(raw)
        if (isRestorePoint(parsed)) point = parsed
      }
    } catch {
      point = null
    }
    if (targetWindow === null) return true
    const document = targetWindow.document
    const scrollY = point?.scrollY ?? 0
    const focusId = point?.focusId ?? null
    let focused = false
    let attempts = 0
    const settle = (): void => {
      targetWindow.scrollTo(0, scrollY)
      if (!focused) {
        const target = focusId === null ? null : document.getElementById(focusId)
        if (target !== null) {
          focusElement(target)
          focused = true
        } else {
          const heading = document.querySelector("h1")
          if (heading instanceof HTMLElement) {
            focusElement(heading)
            focused = true
          }
        }
      }
      const reached = scrollY === 0 || targetWindow.scrollY >= scrollY
      if ((!focused || !reached) && attempts < 60) {
        attempts += 1
        targetWindow.requestAnimationFrame(settle)
      }
    }
    settle()
    return true
  }

  return {
    getState: () => state,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    noteWaiting,
    observeRegistration,
    checkForUpdate,
    requestUpdate,
    dismiss: () => {
      setState({ ...state, dismissed: true })
    },
    reset: () => {
      waitingWorker = null
      setState({ status: "idle", dismissed: false })
    },
    restoreAfterReload,
  }
}

export const updateManager = createUpdateManager()
