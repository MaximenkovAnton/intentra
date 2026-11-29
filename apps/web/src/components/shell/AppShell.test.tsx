import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { act, cleanup, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"
import { i18n } from "../../i18n"
import { installApiMock, jsonResponse } from "../../test/apiMock"
import { intentId, isoNow, meContext, userId } from "../../test/fixtures"
import { installShellApi, renderMiniRouter, SHELL_ROUTES } from "../../test/miniRouter"
import { renderApp } from "../../test/render"
import { AppShell } from "./AppShell"

type Listener = (event: MessageEvent<string>) => void

class FakeEventSource {
  static instances: FakeEventSource[] = []
  readonly url: string
  closed = false
  onopen: (() => void) | null = null
  onerror: (() => void) | null = null
  private readonly listeners = new Map<string, Listener[]>()

  constructor(url: string) {
    this.url = url
    FakeEventSource.instances.push(this)
  }

  addEventListener(type: string, listener: Listener): void {
    const current = this.listeners.get(type) ?? []
    current.push(listener)
    this.listeners.set(type, current)
  }

  close(): void {
    this.closed = true
  }

  emit(type: string, data: unknown, lastEventId = ""): void {
    for (const listener of this.listeners.get(type) ?? []) {
      listener({ data: JSON.stringify(data), lastEventId } as MessageEvent<string>)
    }
  }
}

const originalEventSource = globalThis.EventSource

const stubEventSource = (): void => {
  FakeEventSource.instances = []
  globalThis.EventSource = FakeEventSource as unknown as typeof EventSource
}

const readStyles = (name: string): string =>
  readFileSync(resolve(process.cwd(), "src/styles", name), "utf8")

const requestsTo = (fetchMock: ReturnType<typeof installShellApi>, method: string, path: string) =>  fetchMock.mock.calls.filter(([request]) => {
    const url = new URL(request.url, "http://localhost")
    return request.method.toUpperCase() === method && url.pathname === path
  })

const mediaQuery = (matches: boolean): MediaQueryList =>
  ({
    matches,
    media: "(max-width: 767px)",
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  }) as MediaQueryList

type Arrival = {
  kind: "escalation" | "acceptance" | "gate_failed" | "runner_offline"
  title: string
  sequence: number
}

const arrivalFrame = ({ kind, title, sequence }: Arrival) => ({
  id: `evt-${String(sequence)}`,
  type: "notification.created",
  projectId: null,
  recipientUserId: userId,
  at: isoNow,
  data: {
    notificationId: `00000000-0000-4000-8000-0000000002${String(sequence).padStart(2, "0")}`,
    kind,
    title,
    unreadCount: sequence,
    intentId,
    runnerId: null,
  },
})

const toastCount = (): number => document.querySelectorAll(".p-toast").length

describe("AppShell", () => {
  afterEach(() => {
    if (originalEventSource === undefined) {
      delete (globalThis as { EventSource?: typeof EventSource }).EventSource
    } else {
      globalThis.EventSource = originalEventSource
    }
    vi.restoreAllMocks()
  })

  it("resolves the shell from /api/me/context once", async () => {
    await i18n.changeLanguage("ru")
    const fetchMock = installShellApi()
    const user = userEvent.setup()
    await renderMiniRouter("/today", () => <AppShell />, SHELL_ROUTES)
    await screen.findByRole("button", { name: /Alpha/ })
    await screen.findByText("Участники: 2 · Раннеры: 3")

    expect(requestsTo(fetchMock, "GET", "/api/me/context")).toHaveLength(1)
    expect(requestsTo(fetchMock, "GET", "/api/projects")).toHaveLength(0)
    expect(requestsTo(fetchMock, "GET", "/api/projects/alpha/members")).toHaveLength(0)
    expect(screen.getByText("Участники: 2 · Раннеры: 3")).toBeInTheDocument()
    expect(screen.getByText("Владелец")).toBeInTheDocument()

    const skipLink = screen.getByRole("link", { name: "Перейти к содержимому" })
    expect(skipLink).toHaveAttribute("href", "#main-content")
    const focusables = document.querySelectorAll("a, button, input, select, textarea")
    expect(focusables[0]).toBe(skipLink)

    const main = document.getElementById("main-content")
    expect(main?.tagName).toBe("MAIN")
    expect(main).toHaveAttribute("tabindex", "-1")
    await user.tab()
    expect(skipLink).toHaveFocus()
    await user.keyboard("{Enter}")
    expect(main).toHaveFocus()

    const sidebar = document.querySelector(".p-shell__sidebar")
    expect(sidebar).not.toBeNull()
    const sidebarLinks = within(sidebar as HTMLElement).getAllByRole("link")
    expect(sidebarLinks.map((link) => link.getAttribute("href"))).toEqual([
      "/today",
      "/intents",
      "/projects",
      "/runners",
      "/memory",
      "/settings",
    ])
    for (const label of ["Сегодня", "Интенты", "Проекты", "Runner’ы", "Память", "Настройки"]) {
      expect(within(sidebar as HTMLElement).getByRole("link", { name: label })).toBeInTheDocument()
    }

    expect(screen.getByRole("button", { name: "Новый интент" })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Поиск или команда" })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: /Меню пользователя/ })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: /Alpha/ })).toHaveAttribute("aria-haspopup", "menu")
    expect(document.querySelectorAll('[aria-live="polite"]')).toHaveLength(3)

    const tokens = readStyles("tokens.css")
    expect(tokens).toContain("--sidebar-width: 240px")
    expect(tokens).toContain("--touch-target: 44px")

    const shell = readStyles("shell.css")
    for (const literal of [
      "(max-width: 767px)",
      "(min-width: 768px)",
      "(min-width: 1200px)",
      ".p-shell__sidebar",
      ".p-shell__bottom",
      "env(safe-area-inset-bottom)",
    ]) {
      expect(shell).toContain(literal)
    }
  })

  it("adds the agent team entry for an instance admin only", async () => {
    await i18n.changeLanguage("ru")
    installShellApi({ isAdmin: true })
    await renderMiniRouter("/today", () => <AppShell />, SHELL_ROUTES)
    await screen.findByRole("button", { name: /Alpha/ })

    const sidebar = document.querySelector(".p-shell__sidebar") as HTMLElement
    expect(within(sidebar).getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual([
      "/today",
      "/intents",
      "/projects",
      "/runners",
      "/memory",
      "/settings",
      "/agents",
    ])
    expect(
      within(sidebar).getByRole("link", { name: "Команда агентов" }),
    ).toHaveAttribute("href", "/agents")
    const rail = document.querySelector(".p-shell__rail") as HTMLElement
    expect(rail.querySelectorAll(".p-rail-nav__link")).toHaveLength(7)
    const bottom = document.querySelector(".p-shell__bottom") as HTMLElement
    expect(bottom.querySelectorAll(".p-bottom-nav__link")).toHaveLength(5)
    expect(within(bottom).queryByRole("link", { name: "Команда агентов" })).toBeNull()

    cleanup()
    installShellApi()
    await renderMiniRouter("/today", () => <AppShell />, SHELL_ROUTES)
    await screen.findByRole("button", { name: /Alpha/ })
    const regularSidebar = document.querySelector(".p-shell__sidebar") as HTMLElement
    expect(within(regularSidebar).getAllByRole("link")).toHaveLength(6)
    expect(
      within(regularSidebar).queryByRole("link", { name: "Команда агентов" }),
    ).toBeNull()
  })

  it("leaves the skip link first on the first paint of the real route graph", async () => {
    await i18n.changeLanguage("ru")
    installShellApi()
    const user = userEvent.setup()
    const view = renderApp("/today")

    expect(
      await screen.findByRole("heading", { name: "Сегодня", level: 1 }),
    ).not.toHaveFocus()

    await user.tab()
    expect(screen.getByRole("link", { name: "Перейти к содержимому" })).toHaveFocus()

    view.unmount()
  })

  it("opens exactly one user EventSource for the whole shell", async () => {
    await i18n.changeLanguage("ru")
    stubEventSource()
    installShellApi()
    const user = userEvent.setup()
    await renderMiniRouter("/today", () => <AppShell />, SHELL_ROUTES)
    await screen.findByRole("button", { name: /Alpha/ })

    expect(FakeEventSource.instances).toHaveLength(1)
    expect(FakeEventSource.instances[0]?.url).toBe("/api/events")
    expect(FakeEventSource.instances[0]?.url).not.toContain("project=")

    await user.click(screen.getByRole("button", { name: "Уведомления" }))
    await waitFor(() => {
      expect(document.querySelector(".p-notification-popover")).not.toBeNull()
    })

    expect(FakeEventSource.instances).toHaveLength(1)
  })

  it("renders the bell only above the phone breakpoint", async () => {
    await i18n.changeLanguage("ru")
    installShellApi()
    const matchMedia = vi.spyOn(window, "matchMedia").mockReturnValue(mediaQuery(true))

    await renderMiniRouter("/today", () => <AppShell />, SHELL_ROUTES)
    await screen.findByRole("button", { name: /Alpha/ })
    expect(document.querySelector(".p-topbar__bell")).toBeNull()

    cleanup()
    matchMedia.mockReturnValue(mediaQuery(false))
    await renderMiniRouter("/today", () => <AppShell />, SHELL_ROUTES)
    await screen.findByRole("button", { name: /Alpha/ })
    const topBar = document.querySelector(".p-topbar")
    expect(topBar?.querySelector(".p-topbar__bell")).not.toBeNull()
  })

  it("toasts only escalation and acceptance arrivals", async () => {
    await i18n.changeLanguage("ru")
    stubEventSource()
    installShellApi()
    await renderMiniRouter("/today", () => <AppShell />, SHELL_ROUTES)
    await screen.findByRole("button", { name: /Alpha/ })

    const source = FakeEventSource.instances[0]
    if (source === undefined) throw new Error("expected the user EventSource")

    const frames: Arrival[] = [
      { kind: "escalation", title: "Alpha rollout", sequence: 1 },
      { kind: "acceptance", title: "Хранить интенты", sequence: 2 },
      { kind: "gate_failed", title: "Гейт сборки", sequence: 3 },
      { kind: "runner_offline", title: "build-box", sequence: 4 },
      { kind: "escalation", title: "Согласовать релиз", sequence: 5 },
      { kind: "escalation", title: "Ответить по памяти", sequence: 6 },
    ]
    const expectedCounts = [1, 2, 2, 2, 3, 3]

    frames.forEach((frame, index) => {
      act(() => {
        source.emit("notification.created", arrivalFrame(frame))
      })
      expect(toastCount(), `toast count after frame ${String(index + 1)}`).toBe(
        expectedCounts[index],
      )
    })

    const toasts = Array.from(document.querySelectorAll<HTMLElement>(".p-toast"))
    expect(toasts).toHaveLength(3)
    for (const toast of toasts) {
      expect(toast).toHaveAttribute("role", "status")
    }

    const first = toasts[0]
    expect(first?.textContent).toContain("Требует ответа")
    expect(first?.textContent).toContain("Alpha rollout")
    expect(within(first as HTMLElement).getByRole("button", { name: "Открыть" })).toBeInTheDocument()

    const acceptance = toasts.find((toast) => toast.textContent?.includes("Хранить интенты"))
    expect(acceptance).toBeDefined()
    expect(
      within(acceptance as HTMLElement).getByRole("button", { name: "Открыть" }),
    ).toBeInTheDocument()
    expect(screen.getByRole("heading", { name: "Сегодня" })).toBeInTheDocument()
  })

  it("revokes the browser push before the logout request", async () => {
    await i18n.changeLanguage("ru")
    const order: string[] = []
    const unsubscribe = vi.fn(async () => {
      order.push("unsubscribe")
      throw new Error("unsubscribe failed")
    })
    Object.defineProperty(navigator, "serviceWorker", {
      configurable: true,
      value: {
        getRegistration: async () => ({
          pushManager: { getSubscription: async () => ({ unsubscribe }) },
        }),
      },
    })
    try {
      const fetchMock = installApiMock({
        "GET /api/me/context": () => jsonResponse(meContext),
        "GET /api/auth/me": () => jsonResponse(meContext.user),
        "GET /api/notifications": () =>
          jsonResponse({ items: [], nextCursor: null, unreadCount: 0 }),
        "GET /api/notifications/unread-count": () => jsonResponse({ count: 0 }),
        "POST /api/auth/logout": () => {
          order.push("logout")
          return jsonResponse({ redirectUrl: "https://idp.example.com/logout" })
        },
      })
      const user = userEvent.setup()
      await renderMiniRouter("/today", () => <AppShell />, SHELL_ROUTES)
      await screen.findByRole("button", { name: /Alpha/ })

      await user.click(screen.getByRole("button", { name: /Меню пользователя/ }))
      await user.click(await screen.findByRole("button", { name: "Выйти" }))

      await waitFor(() => {
        expect(order).toEqual(["unsubscribe", "logout"])
      })
      expect(unsubscribe).toHaveBeenCalledTimes(1)
      expect(requestsTo(fetchMock, "POST", "/api/auth/logout")).toHaveLength(1)
    } finally {
      Reflect.deleteProperty(navigator, "serviceWorker")
    }
  })

  it("clears the caches best-effort and still logs out when a clear rejects", async () => {
    const order: string[] = []
    const fetchMock = installApiMock({
      "GET /api/me/context": () => jsonResponse(meContext),
      "GET /api/auth/me": () => jsonResponse(meContext.user),
      "GET /api/notifications": () =>
        jsonResponse({ items: [], nextCursor: null, unreadCount: 0 }),
      "GET /api/notifications/unread-count": () => jsonResponse({ count: 0 }),
      "POST /api/auth/logout": () => {
        order.push("logout")
        return jsonResponse({ redirectUrl: null })
      },
    })
    const deps = {
      revokePush: async () => {
        order.push("revoke")
      },
      clearReadCache: async () => {
        order.push("clear")
        throw new Error("clear failed")
      },
      clearRuntime: async () => {
        order.push("runtime")
      },
      announceSignOut: () => {
        order.push("announce")
      },
    }
    const user = userEvent.setup()
    await renderMiniRouter("/today", () => <AppShell pwa={deps} />, SHELL_ROUTES)
    await screen.findByRole("button", { name: /Alpha/ })

    await user.click(screen.getByRole("button", { name: /Меню пользователя/ }))
    await user.click(await screen.findByRole("button", { name: "Выйти" }))

    await waitFor(() => {
      expect(order).toEqual(["revoke", "clear", "runtime", "announce", "logout"])
    })
    expect(requestsTo(fetchMock, "POST", "/api/auth/logout")).toHaveLength(1)
  })
})
