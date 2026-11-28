import { afterEach, describe, expect, it, vi } from "vitest"
import { UPDATE_RELOAD_KEY, UPDATE_STORAGE_KEY } from "./cacheNames"
import { createUpdateManager } from "./updateManager"

const registrationWith = (
  postMessage: (message: unknown) => void,
  waitingState: ServiceWorkerState = "installed",
): ServiceWorkerRegistration =>
  ({
    active: { state: "activated" },
    waiting: { state: waitingState, postMessage, addEventListener: () => undefined },
    update: async () => undefined,
  }) as unknown as ServiceWorkerRegistration

afterEach(() => {
  window.sessionStorage.clear()
  vi.unstubAllGlobals()
})

describe("update manager", () => {
  it("posts SKIP_WAITING and stores the restore point", async () => {
    vi.stubGlobal("scrollY", 480)
    const trigger = document.createElement("button")
    trigger.id = "pwa-update-trigger"
    document.body.append(trigger)
    trigger.focus()
    const postMessage = vi.fn()
    const registration = registrationWith(postMessage)
    const manager = createUpdateManager({
      getRegistration: async () => registration,
      storage: window.sessionStorage,
      isBlocked: () => false,
      targetWindow: window,
    })
    manager.noteWaiting(registration)

    expect(await manager.requestUpdate()).toBe("updating")
    expect(postMessage).toHaveBeenCalledWith({ type: "SKIP_WAITING" })
    expect(JSON.parse(window.sessionStorage.getItem(UPDATE_STORAGE_KEY) ?? "{}")).toEqual({
      scrollY: 480,
      focusId: "pwa-update-trigger",
    })
    expect(window.sessionStorage.getItem(UPDATE_RELOAD_KEY)).toBe("1")
    trigger.remove()
  })

  it("ignores a first install and a worker that is not waiting", async () => {
    const postMessage = vi.fn()
    const firstInstall = {
      active: null,
      waiting: { state: "installed", postMessage, addEventListener: () => undefined },
      update: async () => undefined,
    } as unknown as ServiceWorkerRegistration
    const manager = createUpdateManager({
      getRegistration: async () => firstInstall,
      storage: window.sessionStorage,
      isBlocked: () => false,
      targetWindow: window,
    })

    manager.noteWaiting(firstInstall)
    expect(manager.getState().status).toBe("idle")

    manager.noteWaiting(registrationWith(postMessage, "activating"))
    expect(manager.getState().status).toBe("idle")
    expect(await manager.requestUpdate()).toBe("unavailable")
    expect(postMessage).not.toHaveBeenCalled()
  })

  it("defers the update while work is unsaved", async () => {
    const postMessage = vi.fn()
    const registration = registrationWith(postMessage)
    const manager = createUpdateManager({
      getRegistration: async () => registration,
      storage: window.sessionStorage,
      isBlocked: () => true,
      targetWindow: window,
    })
    manager.noteWaiting(registration)

    expect(await manager.requestUpdate()).toBe("deferred")
    expect(postMessage).not.toHaveBeenCalled()
    expect(window.sessionStorage.getItem(UPDATE_RELOAD_KEY)).toBeNull()
    expect(manager.getState().status).toBe("deferred")

    manager.dismiss()
    expect(manager.getState()).toEqual({ status: "deferred", dismissed: true })
  })

  it("restores focus and scroll after the update reload", () => {
    const trigger = document.createElement("button")
    trigger.id = "pwa-update-trigger"
    document.body.append(trigger)
    window.sessionStorage.setItem(
      UPDATE_STORAGE_KEY,
      JSON.stringify({ scrollY: 480, focusId: "pwa-update-trigger" }),
    )
    window.sessionStorage.setItem(UPDATE_RELOAD_KEY, "1")
    const scrollTo = vi.fn()
    vi.stubGlobal("scrollTo", scrollTo)
    const manager = createUpdateManager({
      getRegistration: async () => null,
      storage: window.sessionStorage,
      isBlocked: () => false,
      targetWindow: window,
    })

    expect(manager.restoreAfterReload()).toBe(true)
    expect(scrollTo).toHaveBeenCalledWith(0, 480)
    expect(document.activeElement).toBe(trigger)
    expect(window.sessionStorage.getItem(UPDATE_RELOAD_KEY)).toBeNull()
    trigger.remove()
  })

  it("falls back to the first heading when the saved element is gone", () => {
    const heading = document.createElement("h1")
    heading.textContent = "Сегодня"
    document.body.append(heading)
    window.sessionStorage.setItem(
      UPDATE_STORAGE_KEY,
      JSON.stringify({ scrollY: 0, focusId: "missing-element" }),
    )
    window.sessionStorage.setItem(UPDATE_RELOAD_KEY, "1")
    const manager = createUpdateManager({
      getRegistration: async () => null,
      storage: window.sessionStorage,
      isBlocked: () => false,
      targetWindow: window,
    })

    expect(manager.restoreAfterReload()).toBe(true)
    expect(document.activeElement).toBe(heading)
    heading.remove()
  })
})
