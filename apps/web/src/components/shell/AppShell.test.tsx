import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"
import { i18n } from "../../i18n"
import { installApiMock, jsonResponse } from "../../test/apiMock"
import { intentId, isoNow, meContext, today, user as fixtureUser, userId, workView } from "../../test/fixtures"
import { installShellApi, renderMiniRouter, SHELL_ROUTES } from "../../test/miniRouter"
import { renderApp } from "../../test/render"
import { AppShell } from "./AppShell"
import { setShortcutsEnabled } from "./shortcutsStore"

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
    await renderMiniRouter("/overview", () => <AppShell />, SHELL_ROUTES)
    await screen.findByRole("button", { name: /Меню пользователя/ })

    expect(requestsTo(fetchMock, "GET", "/api/me/context")).toHaveLength(1)
    expect(requestsTo(fetchMock, "GET", "/api/projects")).toHaveLength(0)
    expect(requestsTo(fetchMock, "GET", "/api/projects/alpha/members")).toHaveLength(0)

    const skipLink = screen.getByRole("link", { name: "К содержимому" })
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
    expect(sidebarLinks[0]).toHaveAccessibleName("Intentra")
    expect(sidebarLinks[0]).toHaveAttribute("href", "/work")
    expect(sidebarLinks.slice(1).map((link) => link.getAttribute("href"))).toEqual([
      "/work",
      "/projects",
      "/runners",
      "/memory",
      "/settings",
    ])
    for (const label of ["Работа", "Проекты", "Раннеры", "Память", "Настройки"]) {
      expect(within(sidebar as HTMLElement).getByRole("link", { name: label })).toBeInTheDocument()
    }

    expect(
      Array.from(document.querySelectorAll(".p-shell__action button")).map((button) =>
        button.textContent?.trim(),
      ),
    ).toEqual(["Новый интент"])
    expect(
      screen.getAllByRole("button", { name: /^Поиск или команда/ }),
    ).not.toHaveLength(0)
    expect(screen.getByRole("button", { name: /Меню пользователя/ })).toBeInTheDocument()
    expect(document.querySelector(".p-topbar__bell")).not.toBeNull()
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

  it("points the home navigation and every brand at work", async () => {
    await i18n.changeLanguage("ru")
    installShellApi()
    await renderMiniRouter("/overview", () => <AppShell />, SHELL_ROUTES)
    await screen.findByRole("button", { name: /Меню пользователя/ })

    const firstLink = document.querySelector(".p-nav__link")
    expect(firstLink).toHaveTextContent("Работа")
    expect(firstLink).toHaveAttribute("href", "/work")
    expect(document.querySelector(".p-shell__brand")).toHaveAttribute("href", "/work")
    expect(document.querySelector(".p-shell__rail-brand")).toHaveAttribute("href", "/work")
    expect(document.querySelector(".p-topbar__mark")).toHaveAttribute("href", "/work")
  })

  it("adds the agent team entry for an instance admin only", async () => {
    await i18n.changeLanguage("ru")
    installShellApi({ isAdmin: true })
    await renderMiniRouter("/overview", () => <AppShell />, SHELL_ROUTES)
    await screen.findByRole("button", { name: /Меню пользователя/ })

    const sidebar = document.querySelector(".p-shell__sidebar") as HTMLElement
    expect(within(sidebar).getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual([
      "/work",
      "/work",
      "/projects",
      "/runners",
      "/memory",
      "/settings",
      "/agents",
    ])
    expect(
      within(sidebar).getByRole("link", { name: "Агенты" }),
    ).toHaveAttribute("href", "/agents")
    const rail = document.querySelector(".p-shell__rail") as HTMLElement
    expect(rail.querySelectorAll(".p-rail-nav__link")).toHaveLength(6)
    const bottom = document.querySelector(".p-shell__bottom") as HTMLElement
    expect(bottom.querySelectorAll(".p-bottom-nav__link")).toHaveLength(5)
    expect(within(bottom).queryByRole("link", { name: "Агенты" })).toBeNull()

    cleanup()
    installShellApi()
    await renderMiniRouter("/overview", () => <AppShell />, SHELL_ROUTES)
    await screen.findByRole("button", { name: /Меню пользователя/ })
    const regularSidebar = document.querySelector(".p-shell__sidebar") as HTMLElement
    expect(within(regularSidebar).getAllByRole("link")).toHaveLength(6)
    expect(
      within(regularSidebar).queryByRole("link", { name: "Агенты" }),
    ).toBeNull()
  })

  it("lists the workspace sections and puts create above them", async () => {
    await i18n.changeLanguage("ru")
    installShellApi()
    await renderMiniRouter("/overview", () => <AppShell />, SHELL_ROUTES)
    await screen.findByRole("button", { name: /Меню пользователя/ })

    const sidebar = document.querySelector(".p-shell__sidebar") as HTMLElement
    const links = within(sidebar).getAllByRole("link")
    expect(links[0]).toHaveAccessibleName("Intentra")
    expect(links[0]).toHaveAttribute("href", "/work")
    expect(links.slice(1).map((link) => link.getAttribute("href"))).toEqual([
      "/work",
      "/projects",
      "/runners",
      "/memory",
      "/settings",
    ])
    expect(links.slice(1).map((link) => link.textContent)).toEqual([
      "Работа",
      "Проекты",
      "Раннеры",
      "Память",
      "Настройки",
    ])
    const action = sidebar.querySelector(".p-shell__action")
    expect(action?.lastElementChild).toHaveAccessibleName("Новый интент")
    const nav = sidebar.querySelector("nav")
    expect(action?.compareDocumentPosition(nav as Node)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    )
    expect(sidebar.textContent).not.toMatch(/демо|UX-мок|аудит отдельно/i)
  })

  it("opens the palette with the slash shortcut", async () => {
    await i18n.changeLanguage("ru")
    installShellApi()
    const user = userEvent.setup()
    await renderMiniRouter("/overview", () => <AppShell />, SHELL_ROUTES)
    await screen.findByRole("button", { name: /Меню пользователя/ })

    expect(document.querySelector(".p-palette-trigger__shortcut")?.textContent).toBe("⌘K")

    await user.keyboard("/")
    expect(await screen.findByRole("dialog")).toBeInTheDocument()
    await user.keyboard("/")
    expect(screen.getAllByRole("dialog")).toHaveLength(1)
    await user.keyboard("{Escape}")
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull()
    })

    await user.keyboard("{Control>}k{/Control}")
    expect(await screen.findByRole("dialog")).toBeInTheDocument()
    await user.keyboard("{Escape}")
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull()
    })

    const input = document.createElement("input")
    input.setAttribute("aria-label", "Поле вне оболочки")
    document.body.append(input)
    input.focus()
    await user.keyboard("/")
    expect(screen.queryByRole("dialog")).toBeNull()
    expect(input).toHaveValue("/")
    input.remove()
  })

  it("opens the shortcuts help with the question mark and honours the off setting", async () => {
    await i18n.changeLanguage("ru")
    installShellApi()
    const user = userEvent.setup()
    await renderMiniRouter("/overview", () => <AppShell />, SHELL_ROUTES)
    const trigger = await screen.findByRole("button", { name: /^Поиск или команда/ })

    trigger.focus()
    fireEvent.keyDown(trigger, { key: "?", shiftKey: true })
    const dialog = await screen.findByRole("dialog", { name: "Сочетания клавиш" })
    expect(within(dialog).getByText("Показать сочетания клавиш")).toBeInTheDocument()
    await user.keyboard("{Escape}")
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull()
    })
    expect(trigger).toHaveFocus()

    setShortcutsEnabled(false)
    await user.keyboard("/")
    fireEvent.keyDown(trigger, { key: "?", shiftKey: true })
    expect(screen.queryByRole("dialog")).toBeNull()

    await user.keyboard("{Control>}k{/Control}")
    expect(await screen.findByRole("dialog")).toBeInTheDocument()
    await user.keyboard("{Escape}")
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull()
    })

    setShortcutsEnabled(true)
  })

  it("leaves the skip link first on the first paint of the real route graph", async () => {
    await i18n.changeLanguage("ru")
    installShellApi()
    const user = userEvent.setup()
    const view = renderApp("/work")

    expect(
      await screen.findByRole("heading", { name: "Работа", level: 1 }),
    ).not.toHaveFocus()

    await user.tab()
    expect(screen.getByRole("link", { name: "К содержимому" })).toHaveFocus()

    view.unmount()
  })

  it("opens exactly one user EventSource for the whole shell", async () => {
    await i18n.changeLanguage("ru")
    stubEventSource()
    installShellApi()
    const user = userEvent.setup()
    await renderMiniRouter("/overview", () => <AppShell />, SHELL_ROUTES)
    await screen.findByRole("button", { name: /Меню пользователя/ })

    expect(FakeEventSource.instances).toHaveLength(1)
    expect(FakeEventSource.instances[0]?.url).toBe("/api/events")
    expect(FakeEventSource.instances[0]?.url).not.toContain("project=")

    await user.click(screen.getByRole("button", { name: "Уведомления" }))
    await waitFor(() => {
      expect(document.querySelector(".p-notification-popover")).not.toBeNull()
    })

    expect(FakeEventSource.instances).toHaveLength(1)
  })

  it("does not host arrival toasts for background events", async () => {
    await i18n.changeLanguage("ru")
    stubEventSource()
    installShellApi()
    await renderMiniRouter("/overview", () => <AppShell />, SHELL_ROUTES)
    await screen.findByRole("button", { name: /Меню пользователя/ })

    const source = FakeEventSource.instances[0]
    if (source === undefined) throw new Error("expected the user EventSource")

    act(() => {
      source.emit(
        "notification.created",
        arrivalFrame({ kind: "escalation", title: "Alpha rollout", sequence: 1 }),
      )
    })

    expect(toastCount()).toBe(0)
    const shell = readFileSync(
      resolve(process.cwd(), "src/components/shell/AppShell.tsx"),
      "utf8",
    )
    expect(shell).not.toContain("NotificationToasts")
    expect(shell).not.toContain("notifications.toasts")
  })

  it("tracks the visual viewport on the document element", async () => {
    await i18n.changeLanguage("ru")
    installShellApi()
    const viewport = {
      height: 400,
      offsetTop: 0,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }
    Object.defineProperty(window, "visualViewport", { configurable: true, value: viewport })
    const innerHeight = vi.spyOn(window, "innerHeight", "get").mockReturnValue(700)
    await renderMiniRouter("/overview", () => <AppShell />, SHELL_ROUTES)
    await screen.findByRole("button", { name: /Меню пользователя/ })

    const root = document.documentElement
    expect(root.style.getPropertyValue("--visual-viewport-height")).toBe("400px")
    expect(root.style.getPropertyValue("--keyboard-inset")).toBe("300px")

    cleanup()
    expect(root.style.getPropertyValue("--visual-viewport-height")).toBe("")
    expect(root.style.getPropertyValue("--keyboard-inset")).toBe("")
    innerHeight.mockRestore()
    Reflect.deleteProperty(window, "visualViewport")
  })

  it("places the workspace switcher in the sidebar, the rail and the phone top bar", async () => {
    await i18n.changeLanguage("ru")
    installShellApi()
    await renderMiniRouter("/overview", () => <AppShell />, SHELL_ROUTES)
    await screen.findByRole("button", { name: /Меню пользователя/ })

    const triggers = document.querySelectorAll(".p-workspace-switcher__trigger")
    expect(triggers).toHaveLength(3)
    const sidebar = document.querySelector(".p-shell__sidebar") as HTMLElement
    const rail = document.querySelector(".p-shell__rail") as HTMLElement
    const topbar = document.querySelector(".p-topbar") as HTMLElement
    expect(sidebar.querySelectorAll(".p-workspace-switcher__trigger")).toHaveLength(1)
    expect(rail.querySelectorAll(".p-workspace-switcher__trigger")).toHaveLength(1)
    expect(topbar.querySelectorAll(".p-workspace-switcher__trigger")).toHaveLength(1)
    expect(sidebar.querySelector(".p-workspace-switcher")).not.toBeNull()
    expect(rail.querySelector(".p-workspace-switcher")).not.toBeNull()
    expect(topbar.querySelector(".p-workspace-switcher")).not.toBeNull()
    expect(topbar.firstElementChild).toHaveClass("p-workspace-switcher")
    expect(
      document.querySelector(".p-shell__main")?.querySelector(".p-workspace-switcher"),
    ).toBeNull()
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
      await renderMiniRouter("/overview", () => <AppShell />, SHELL_ROUTES)
      await screen.findByRole("button", { name: /Меню пользователя/ })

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

  it("shows the Work attention and offline runner counters in every navigation", async () => {
    await i18n.changeLanguage("ru")
    const baseRunner = workView.queue.runners[0]
    if (baseRunner === undefined) throw new Error("expected a runner fixture")
    const work = {
      ...workView,
      queue: {
        ...workView.queue,
        runners: [
          ...workView.queue.runners,
          {
            ...baseRunner,
            runnerId: "00000000-0000-4000-8000-000000000302",
            name: "offline-box",
            online: false,
            free: 0,
          },
        ],
      },
    }
    installApiMock({
      "GET /api/me/context": () => jsonResponse(meContext),
      "GET /api/auth/me": () => jsonResponse(fixtureUser),
      "GET /api/today": () => jsonResponse(today),
      "GET /api/notifications": () =>
        jsonResponse({ items: [], nextCursor: null, unreadCount: 0 }),
      "GET /api/notifications/unread-count": () => jsonResponse({ count: 0 }),
      "GET /api/workspaces/platform/work": () => jsonResponse(work),
      "GET /api/workspaces/platform/notifications/active": () =>
        jsonResponse({ items: [], total: 0, generatedAt: isoNow }),
    })
    await renderMiniRouter("/work", () => <AppShell />, SHELL_ROUTES)
    await screen.findByRole("button", { name: /Меню пользователя/ })

    const attention = workView.attention.length
    const sidebar = document.querySelector(".p-shell__sidebar") as HTMLElement
    const rail = document.querySelector(".p-shell__rail") as HTMLElement
    const bottom = document.querySelector(".p-shell__bottom") as HTMLElement
    expect(
      await within(sidebar).findByRole("link", { name: `Работа ${String(attention)}` }),
    ).toBeInTheDocument()
    expect(
      within(rail).getByRole("link", {
        name: `Работа, ${String(attention)} требуют внимания`,
      }),
    ).toBeInTheDocument()
    expect(
      within(bottom).getByRole("link", { name: `Работа ${String(attention)}` }),
    ).toBeInTheDocument()
    expect(within(sidebar).getByRole("link", { name: "Раннеры 1" })).toBeInTheDocument()
    expect(
      within(rail).getByRole("link", { name: "Раннеры, 1 требует внимания" }),
    ).toBeInTheDocument()
    expect(within(bottom).getByRole("link", { name: "Раннеры 1" })).toBeInTheDocument()
    expect(within(sidebar).getByRole("link", { name: "Проекты" })).toBeInTheDocument()
    const live = document.querySelector(".p-shell__live") as HTMLElement
    expect(live).toHaveTextContent("1 из 2 онлайн · 1 офлайн")
  })

  it("loads the account density and migrates a local preference to the default account", async () => {
    await i18n.changeLanguage("ru")
    window.localStorage.setItem("intentra.density", "compact")
    const bodies: unknown[] = []
    const context = { ...meContext, user: { ...meContext.user, density: "comfortable" as const } }
    installApiMock({
      "GET /api/me/context": () => jsonResponse(context),
      "GET /api/auth/me": () => jsonResponse(context.user),
      "GET /api/today": () => jsonResponse(today),
      "GET /api/notifications": () =>
        jsonResponse({ items: [], nextCursor: null, unreadCount: 0 }),
      "GET /api/notifications/unread-count": () => jsonResponse({ count: 0 }),
      "PATCH /api/auth/me": async (request) => {
        const body = (await request.json()) as { density: "comfortable" | "compact" }
        bodies.push(body)
        return jsonResponse({ ...context.user, density: body.density })
      },
    })
    await renderMiniRouter("/overview", () => <AppShell />, SHELL_ROUTES)
    await screen.findByRole("button", { name: /Меню пользователя/ })

    await waitFor(() => {
      expect(bodies).toEqual([{ density: "compact" }])
    })
    expect(document.documentElement.dataset.density).toBe("compact")
    expect(window.localStorage.getItem("intentra.density")).toBe("compact")
  })

  it("loads a non-default account density into the store and localStorage", async () => {
    await i18n.changeLanguage("ru")
    const context = { ...meContext, user: { ...meContext.user, density: "compact" as const } }
    installApiMock({
      "GET /api/me/context": () => jsonResponse(context),
      "GET /api/auth/me": () => jsonResponse(context.user),
      "GET /api/today": () => jsonResponse(today),
      "GET /api/notifications": () =>
        jsonResponse({ items: [], nextCursor: null, unreadCount: 0 }),
      "GET /api/notifications/unread-count": () => jsonResponse({ count: 0 }),
    })
    await renderMiniRouter("/overview", () => <AppShell />, SHELL_ROUTES)
    await screen.findByRole("button", { name: /Меню пользователя/ })

    await waitFor(() => {
      expect(document.documentElement.dataset.density).toBe("compact")
    })
    expect(window.localStorage.getItem("intentra.density")).toBe("compact")
  })

  it("hides the phone bottom bar on detail routes and returns through the top-bar back arrow", async () => {
    await i18n.changeLanguage("ru")
    installShellApi()
    const user = userEvent.setup()
    const router = await renderMiniRouter("/projects/alpha", () => <AppShell />, SHELL_ROUTES)
    await screen.findByRole("button", { name: /Меню пользователя/ })

    expect(document.querySelector(".p-shell")).toHaveClass("p-shell--detail")
    expect(document.querySelector(".p-shell__bottom")).not.toBeNull()
    expect(readStyles("shell.css")).toContain(".p-shell--detail .p-shell__bottom")
    const back = screen.getByRole("button", { name: "Назад" })
    expect(back).toHaveClass("p-topbar__back")

    await user.click(back)
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/projects")
    })
  })

  it("keeps the bottom bar on root routes and shows the live footer and rail slots", async () => {
    await i18n.changeLanguage("ru")
    installShellApi({ work: workView })
    await renderMiniRouter("/work", () => <AppShell />, SHELL_ROUTES)
    await screen.findByRole("button", { name: /Меню пользователя/ })

    expect(document.querySelector(".p-shell")).not.toHaveClass("p-shell--detail")
    expect(document.querySelector(".p-shell__bottom")).not.toBeNull()
    expect(screen.queryByRole("button", { name: "Назад" })).toBeNull()

    const live = document.querySelector(".p-shell__live") as HTMLElement
    expect(live).toHaveAttribute("aria-label", "Живые обновления")
    expect(live).toHaveTextContent("Живые обновления")
    expect(live).toHaveTextContent("Подключаемся…")
    await waitFor(() => expect(live).toHaveTextContent("1 из 1 онлайн"))

    const rail = document.querySelector(".p-shell__rail") as HTMLElement
    expect(within(rail).getByRole("link", { name: "Настройки" })).toHaveAttribute(
      "href",
      "/settings",
    )
    expect(
      within(rail).getByRole("link", { name: "AL — Профиль: Ada Lovelace" }),
    ).toHaveAttribute("href", "/settings")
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
    await renderMiniRouter("/overview", () => <AppShell pwa={deps} />, SHELL_ROUTES)
    await screen.findByRole("button", { name: /Меню пользователя/ })

    await user.click(screen.getByRole("button", { name: /Меню пользователя/ }))
    await user.click(await screen.findByRole("button", { name: "Выйти" }))

    await waitFor(() => {
      expect(order).toEqual(["revoke", "clear", "runtime", "announce", "logout"])
    })
    expect(requestsTo(fetchMock, "POST", "/api/auth/logout")).toHaveLength(1)
  })
})
