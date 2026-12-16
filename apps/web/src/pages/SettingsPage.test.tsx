import { configure, screen, waitFor, within } from "@testing-library/react"
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"
import { i18n } from "../i18n"
import { startInstallCapture } from "../pwa/install"
import { updateManager } from "../pwa/updateManager"
import { installApiMock, jsonResponse } from "../test/apiMock"
import { user } from "../test/fixtures"
import { createInstallEnvironment, installPromptEvent } from "../test/pwaUpdate"
import { renderWithProviders } from "../test/render"
import { SettingsPage } from "./SettingsPage"

configure({ asyncUtilTimeout: 5_000 })

type FetchMock = ReturnType<typeof installApiMock>

const renderSettings = (initialPath = "/settings") => {
  const rootRoute = createRootRoute()
  const routeTree = rootRoute.addChildren([
    createRoute({ getParentRoute: () => rootRoute, path: "/settings", component: SettingsPage }),
    createRoute({
      getParentRoute: () => rootRoute,
      path: "/settings/notifications",
      component: SettingsPage,
    }),
  ])
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [initialPath] }),
  })
  return { ...renderWithProviders(<RouterProvider router={router} />), router }
}

const requestCalls = (fetchMock: FetchMock, method: string, path: string): Request[] =>
  fetchMock.mock.calls
    .map(([request]) => request)
    .filter(
      (request) =>
        request.method.toUpperCase() === method &&
        new URL(request.url, "http://localhost").pathname === path,
    )

const phoneMediaQuery = (query: string): MediaQueryList =>
  ({
    matches: query === "(max-width: 767px)",
    media: query,
    onchange: null,
    addListener: () => undefined,
    removeListener: () => undefined,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    dispatchEvent: () => false,
  }) as MediaQueryList

const chooseTimeZone = async (
  events: ReturnType<typeof userEvent.setup>,
  zone: string,
): Promise<void> => {
  await events.click(await screen.findByRole("button", { name: /Часовой пояс/ }))
  await events.type(await screen.findByRole("combobox", { name: "Часовой пояс" }), zone)
  await events.click(await screen.findByRole("option", { name: new RegExp(zone) }))
}

describe("SettingsPage", () => {
  afterEach(() => {
    vi.restoreAllMocks()
    window.localStorage.removeItem("intentra.density")
    delete document.documentElement.dataset.density
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 1024 })
  })

  it("renders identity, language, theme and the animation switch", async () => {
    await i18n.changeLanguage("ru")
    installApiMock({ "GET /api/auth/me": () => jsonResponse(user) })
    const view = userEvent.setup()
    renderSettings()

    expect(await screen.findByText("Ada Lovelace")).toBeInTheDocument()
    expect(screen.getByText("ada@example.com")).toBeInTheDocument()
    expect(screen.getByText("Профиль из Pocket ID")).toBeInTheDocument()
    expect(screen.getByText("Тема, язык, время и поведение приложения.")).toBeInTheDocument()
    const nav = screen.getByRole("navigation", { name: "Разделы настроек" })
    expect(within(nav).getByRole("link", { name: "Общие" })).toHaveAttribute("href", "/settings")
    expect(within(nav).getByRole("link", { name: "Уведомления" })).toHaveAttribute(
      "href",
      "/settings/notifications",
    )
    expect(within(nav).getByRole("link", { name: "Общие" })).toHaveAttribute(
      "aria-current",
      "page",
    )
    expect(within(nav).getByRole("link", { name: "Уведомления" })).not.toHaveAttribute(
      "aria-current",
    )
    expect(screen.getByText("Администратор интентра")).toBeInTheDocument()
    expect(screen.getByText("Язык")).toBeInTheDocument()
    expect(screen.getByText("Тема")).toBeInTheDocument()
    expect(screen.getByText("Анимация")).toBeInTheDocument()
    expect(screen.getByRole("switch", { name: "Анимация" })).toHaveAttribute("aria-checked", "true")
    expect(screen.getByText("Pocket ID")).toBeInTheDocument()
    expect(document.querySelector('input[type="password"]')).toBeNull()
    expect(screen.getAllByRole("button", { name: "Русский" }).length).toBeGreaterThan(0)
    expect(screen.getAllByRole("button", { name: "English" }).length).toBeGreaterThan(0)
    expect(screen.getAllByRole("button", { name: "Светлая" }).length).toBeGreaterThan(0)
    expect(screen.getAllByRole("button", { name: "Тёмная" }).length).toBeGreaterThan(0)
    expect(screen.getAllByRole("button", { name: "Системная" }).length).toBeGreaterThan(0)

    await view.click(screen.getByRole("switch", { name: "Анимация" }))
    expect(window.localStorage.getItem("intentra.motion")).toBe("off")
    expect(document.documentElement.dataset.motion).toBe("off")
  })

  it("persists the shortcuts switch under the stable key", async () => {
    await i18n.changeLanguage("ru")
    installApiMock({ "GET /api/auth/me": () => jsonResponse(user) })
    const events = userEvent.setup()
    renderSettings()

    const toggle = await screen.findByRole("switch", { name: "Сочетания клавиш" })
    expect(toggle).toHaveAttribute("aria-checked", "true")
    await events.click(toggle)
    expect(toggle).toHaveAttribute("aria-checked", "false")
    expect(window.localStorage.getItem("intentra.shortcuts")).toBe("off")
    await events.click(toggle)
    expect(toggle).toHaveAttribute("aria-checked", "true")
    expect(window.localStorage.getItem("intentra.shortcuts")).toBe("on")
  })

  it("persists and applies the density preference through the account", async () => {
    await i18n.changeLanguage("ru")
    const bodies: unknown[] = []
    installApiMock({
      "GET /api/auth/me": () => jsonResponse(user),
      "PATCH /api/auth/me": async (request: Request) => {
        const body = (await request.json()) as { density: string }
        bodies.push(body)
        return jsonResponse({ ...user, density: body.density })
      },
    })
    const events = userEvent.setup()
    renderSettings()

    const group = await screen.findByRole("group", { name: "Плотность" })
    expect(within(group).getByRole("button", { name: "Комфортная" })).toHaveAttribute(
      "aria-pressed",
      "true",
    )
    await events.click(within(group).getByRole("button", { name: "Компактная" }))
    expect(window.localStorage.getItem("intentra.density")).toBe("compact")
    expect(document.documentElement.dataset.density).toBe("compact")
    await waitFor(() => {
      expect(bodies).toEqual([{ density: "compact" }])
    })
    await events.click(within(group).getByRole("button", { name: "Комфортная" }))
    expect(window.localStorage.getItem("intentra.density")).toBe("comfortable")
    expect(document.documentElement.dataset.density).toBe("comfortable")
    await waitFor(() => {
      expect(bodies).toEqual([{ density: "compact" }, { density: "comfortable" }])
    })
  })

  it("keeps the local density fallback when the account save fails", async () => {
    await i18n.changeLanguage("ru")
    installApiMock({
      "GET /api/auth/me": () => jsonResponse(user),
      "PATCH /api/auth/me": () => jsonResponse({ code: "INTERNAL", message: "boom" }, 500),
    })
    const events = userEvent.setup()
    renderSettings()

    const group = await screen.findByRole("group", { name: "Плотность" })
    await events.click(within(group).getByRole("button", { name: "Компактная" }))
    expect(window.localStorage.getItem("intentra.density")).toBe("compact")
    expect(document.documentElement.dataset.density).toBe("compact")
    expect(within(group).getByRole("button", { name: "Компактная" })).toHaveAttribute(
      "aria-pressed",
      "true",
    )
  })

  it("renders the time zone from the profile", async () => {
    await i18n.changeLanguage("ru")
    installApiMock({ "GET /api/auth/me": () => jsonResponse(user) })
    renderSettings()

    const control = await screen.findByRole("button", { name: /Часовой пояс/ })
    expect(control).toHaveTextContent("UTC")
  })

  it("saves the time zone through the profile route", async () => {
    await i18n.changeLanguage("ru")
    const bodies: unknown[] = []
    const fetchMock = installApiMock({
      "GET /api/auth/me": () => jsonResponse(user),
      "PATCH /api/auth/me": async (request: Request) => {
        bodies.push(await request.json())
        return jsonResponse({ ...user, timezone: "Asia/Tokyo" })
      },
    })
    const events = userEvent.setup()
    renderSettings()

    await chooseTimeZone(events, "Asia/Tokyo")

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Часовой пояс/ })).toHaveTextContent("Asia/Tokyo")
    })
    expect(bodies).toEqual([{ timezone: "Asia/Tokyo" }])
    expect(requestCalls(fetchMock, "PATCH", "/api/channels")).toHaveLength(0)
  })

  it("rolls back a failed time-zone save", async () => {
    await i18n.changeLanguage("ru")
    installApiMock({
      "GET /api/auth/me": () => jsonResponse(user),
      "PATCH /api/auth/me": () => jsonResponse({ code: "INTERNAL", message: "boom" }, 500),
    })
    const events = userEvent.setup()
    renderSettings()

    await chooseTimeZone(events, "Asia/Tokyo")

    expect(await screen.findByRole("alert")).toHaveTextContent("Не удалось сохранить часовой пояс")
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Часовой пояс/ })).toHaveTextContent("UTC")
    })
  })

  it("opens the time zone picker as a sheet on a phone width", async () => {
    await i18n.changeLanguage("ru")
    const bodies: unknown[] = []
    installApiMock({
      "GET /api/auth/me": () => jsonResponse(user),
      "PATCH /api/auth/me": async (request: Request) => {
        bodies.push(await request.json())
        return jsonResponse({ ...user, timezone: "Asia/Tokyo" })
      },
    })
    vi.spyOn(window, "matchMedia").mockImplementation(phoneMediaQuery)
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 390 })
    const events = userEvent.setup()
    renderSettings()

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Часовой пояс/ })).toHaveAttribute(
        "aria-haspopup",
        "dialog",
      )
    })
    await events.click(screen.getByRole("button", { name: /Часовой пояс/ }))
    const dialog = await screen.findByRole("dialog", { name: "Часовой пояс" })
    await events.click(within(dialog).getByRole("button", { name: /Часовой пояс/ }))
    const search = await within(dialog).findByRole("combobox", { name: "Часовой пояс" })
    await events.type(search, "Asia/Tokyo")
    await events.click(await within(dialog).findByRole("option", { name: /Asia\/Tokyo/ }))

    expect(bodies).toEqual([{ timezone: "Asia/Tokyo" }])
    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "Часовой пояс" })).toBeNull()
    })
  })

  it("links to the notification settings", async () => {
    await i18n.changeLanguage("ru")
    installApiMock({ "GET /api/auth/me": () => jsonResponse(user) })
    renderSettings()

    const link = await screen.findByRole("link", { name: "Настройки уведомлений" })
    expect(link).toHaveAttribute("href", "/settings/notifications")
  })

  it("navigates between settings sections inside the router", async () => {
    await i18n.changeLanguage("ru")
    installApiMock({ "GET /api/auth/me": () => jsonResponse(user) })
    const events = userEvent.setup()
    const view = renderSettings()

    const nav = await screen.findByRole("navigation", { name: "Разделы настроек" })
    await events.click(within(nav).getByRole("link", { name: "Уведомления" }))

    await waitFor(() => {
      expect(view.router.state.location.pathname).toBe("/settings/notifications")
    })
    const active = screen.getByRole("navigation", { name: "Разделы настроек" })
    expect(within(active).getByRole("link", { name: "Уведомления" })).toHaveAttribute(
      "aria-current",
      "page",
    )
    expect(within(active).getByRole("link", { name: "Общие" })).not.toHaveAttribute(
      "aria-current",
    )
  })

  it("shows the install row in settings", async () => {
    await i18n.changeLanguage("ru")
    installApiMock({ "GET /api/auth/me": () => jsonResponse(user) })
    const { environment, emit } = createInstallEnvironment()
    startInstallCapture(environment)
    emit(
      "beforeinstallprompt",
      installPromptEvent("accepted", {
        prompt: vi.fn(async () => undefined),
        preventDefault: vi.fn(),
      }),
    )
    renderSettings()

    expect(
      await screen.findByRole("button", { name: "Установить приложение" }),
    ).toBeInTheDocument()
  })

  it("shows the pending update in settings after the toast is dismissed", async () => {
    await i18n.changeLanguage("ru")
    installApiMock({ "GET /api/auth/me": () => jsonResponse(user) })
    const registration = {
      active: { state: "activated" },
      waiting: { state: "installed", postMessage: vi.fn(), addEventListener: () => undefined },
      update: async () => undefined,
    } as unknown as ServiceWorkerRegistration
    updateManager.noteWaiting(registration)
    updateManager.dismiss()
    renderSettings()

    expect(await screen.findByText("Доступно обновление")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Обновить" })).toBeInTheDocument()
    updateManager.reset()
  })
})
