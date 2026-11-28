import { vi } from "vitest"
import { createUpdateManager } from "../pwa/updateManager"
import type { UpdateManager } from "../pwa/updateManager"
import type { InstallEnvironment } from "../pwa/install"

export const createWaitingUpdateManager = (): {
  manager: UpdateManager
  postMessage: ReturnType<typeof vi.fn>
} => {
  const postMessage = vi.fn()
  const registration = {
    active: { state: "activated" },
    waiting: { state: "installed", postMessage, addEventListener: () => undefined },
    update: async () => undefined,
  } as unknown as ServiceWorkerRegistration
  const manager = createUpdateManager({
    getRegistration: async () => registration,
    storage: window.sessionStorage,
    targetWindow: window,
  })
  manager.noteWaiting(registration)
  return { manager, postMessage }
}

export type InstallEnvironmentFixture = {
  environment: InstallEnvironment
  emit: (type: string, event: Event) => void
}

export const createInstallEnvironment = (
  overrides: Partial<InstallEnvironment> = {},
): InstallEnvironmentFixture => {
  const listeners = new Map<string, (event: Event) => void>()
  return {
    environment: {
      addEventListener: (type, listener) => {
        listeners.set(type, listener)
      },
      matchMedia: () => ({ matches: false }),
      userAgent: "Mozilla/5.0 Chrome/124.0",
      ...overrides,
    },
    emit: (type, event) => listeners.get(type)?.(event),
  }
}

export const installPromptEvent = (
  outcome: "accepted" | "dismissed",
  spies: { prompt: () => Promise<void>; preventDefault: () => void },
): Event =>
  ({
    preventDefault: spies.preventDefault,
    prompt: spies.prompt,
    userChoice: Promise.resolve({ outcome }),
  }) as unknown as Event
