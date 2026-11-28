export type InstallState = "unsupported" | "available" | "ios" | "installed"

export type InstallPromptEvent = {
  preventDefault: () => void
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>
}

export type InstallEnvironment = {
  addEventListener: (type: string, listener: (event: Event) => void) => void
  matchMedia: (query: string) => { matches: boolean }
  userAgent: string
}

export type InstallStore = {
  getState: () => InstallState
  subscribe: (listener: () => void) => () => void
  promptInstall: () => Promise<void>
}

const DISPLAY_STANDALONE = "(display-mode: standalone)"

const isInstallPromptEvent = (event: Event): event is Event & InstallPromptEvent =>
  "prompt" in event && "userChoice" in event && "preventDefault" in event

const browserEnvironment = (): InstallEnvironment => ({
  addEventListener: (type, listener) => {
    window.addEventListener(type, listener)
  },
  matchMedia: (query) => window.matchMedia(query),
  userAgent: typeof navigator === "undefined" ? "" : navigator.userAgent,
})

export const createInstallStore = (environment: InstallEnvironment): InstallStore => {
  const listeners = new Set<() => void>()
  const standalone = environment.matchMedia(DISPLAY_STANDALONE).matches
  const ios = /iPad|iPhone|iPod/.test(environment.userAgent)
  let state: InstallState = standalone ? "installed" : ios ? "ios" : "unsupported"
  let promptEvent: InstallPromptEvent | null = null

  const setState = (next: InstallState): void => {
    state = next
    for (const listener of listeners) listener()
  }

  environment.addEventListener("beforeinstallprompt", (event) => {
    if (!isInstallPromptEvent(event)) return
    event.preventDefault()
    promptEvent = event
    setState("available")
  })

  environment.addEventListener("appinstalled", () => {
    promptEvent = null
    setState("installed")
  })

  return {
    getState: () => state,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    promptInstall: async () => {
      const event = promptEvent
      if (event === null) return
      try {
        await event.prompt()
        const choice = await event.userChoice
        promptEvent = null
        setState(choice.outcome === "accepted" ? "installed" : "available")
      } catch {
        return
      }
    },
  }
}

let activeStore = createInstallStore(browserEnvironment())

export const startInstallCapture = (environment?: InstallEnvironment): InstallStore => {
  if (environment !== undefined) activeStore = createInstallStore(environment)
  return activeStore
}

export const getInstallStore = (): InstallStore => activeStore
