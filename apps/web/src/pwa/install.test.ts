import { afterEach, describe, expect, it, vi } from "vitest"
import { createInstallStore, startInstallCapture } from "./install"
import type { InstallEnvironment } from "./install"

type FakeEnvironment = {
  environment: InstallEnvironment
  emit: (type: string, event: Event) => void
}

const createEnvironment = (overrides: Partial<InstallEnvironment> = {}): FakeEnvironment => {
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

const promptEvent = (
  outcome: "accepted" | "dismissed",
  spies: { prompt: () => Promise<void>; preventDefault: () => void },
): Event =>
  ({
    preventDefault: spies.preventDefault,
    prompt: spies.prompt,
    userChoice: Promise.resolve({ outcome }),
  }) as unknown as Event

afterEach(() => {
  vi.unstubAllGlobals()
})

describe("install store", () => {
  it("captures the prompt at startup with no PWA row mounted and exposes the iOS fallback", () => {
    const { environment, emit } = createEnvironment()
    const store = startInstallCapture(environment)
    expect(document.body.textContent).toBe("")

    const preventDefault = vi.fn()
    const prompt = vi.fn(async () => undefined)
    emit("beforeinstallprompt", promptEvent("accepted", { preventDefault, prompt }))
    expect(preventDefault).toHaveBeenCalledTimes(1)
    expect(store.getState()).toBe("available")

    const ios = createInstallStore(
      createEnvironment({ userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)" })
        .environment,
    )
    expect(ios.getState()).toBe("ios")

    const installed = createInstallStore(
      createEnvironment({ matchMedia: () => ({ matches: true }) }).environment,
    )
    expect(installed.getState()).toBe("installed")

    expect(createInstallStore(createEnvironment().environment).getState()).toBe("unsupported")
  })

  it("keeps the store that captured the prompt when the runtime starts", () => {
    const { environment, emit } = createEnvironment()
    const captured = startInstallCapture(environment)
    emit(
      "beforeinstallprompt",
      promptEvent("accepted", { preventDefault: vi.fn(), prompt: vi.fn(async () => undefined) }),
    )
    expect(captured.getState()).toBe("available")

    const startup = startInstallCapture()
    expect(startup).toBe(captured)
    expect(startup.getState()).toBe("available")
    expect(startInstallCapture()).toBe(startup)
  })

  it("prompts the captured install event and reflects the user choice", async () => {
    const { environment, emit } = createEnvironment()
    const store = startInstallCapture(environment)
    const prompt = vi.fn(async () => undefined)
    const preventDefault = vi.fn()
    emit("beforeinstallprompt", promptEvent("accepted", { preventDefault, prompt }))

    await store.promptInstall()
    expect(prompt).toHaveBeenCalledTimes(1)
    expect(store.getState()).toBe("installed")

    emit("appinstalled", new Event("appinstalled"))
    expect(store.getState()).toBe("installed")
  })

  it("records the installed state when the browser confirms the install", () => {
    const { environment, emit } = createEnvironment()
    const store = startInstallCapture(environment)
    expect(store.getState()).toBe("unsupported")
    emit("appinstalled", new Event("appinstalled"))
    expect(store.getState()).toBe("installed")
  })
})
