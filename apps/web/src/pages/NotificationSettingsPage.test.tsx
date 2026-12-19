import type { ChannelPreference, ChannelSettings, NotificationKind } from "@intentra/contracts"
import { configure, fireEvent, screen, waitFor, within } from "@testing-library/react"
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
import { installApiMock, jsonResponse } from "../test/apiMock"
import { renderWithProviders } from "../test/render"
import { NotificationSettingsPage } from "./NotificationSettingsPage"

configure({ asyncUtilTimeout: 5_000 })

const renderNotificationSettings = (initialPath = "/settings/notifications") => {
  const rootRoute = createRootRoute()
  const routeTree = rootRoute.addChildren([
    createRoute({
      getParentRoute: () => rootRoute,
      path: "/settings",
      component: NotificationSettingsPage,
    }),
    createRoute({
      getParentRoute: () => rootRoute,
      path: "/settings/notifications",
      component: NotificationSettingsPage,
    }),
  ])
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [initialPath] }),
  })
  return { ...renderWithProviders(<RouterProvider router={router} />), router }
}

const KINDS: readonly NotificationKind[] = [
  "escalation",
  "acceptance",
  "gate_failed",
  "runner_offline",
]

const deviceOneId = "00000000-0000-4000-8000-000000000021"
const deviceTwoId = "00000000-0000-4000-8000-000000000022"

const publicKey = Buffer.from(new Uint8Array(65).fill(7)).toString("base64url")

const preference = (kind: NotificationKind, push = true): ChannelPreference => ({
  kind,
  inApp: true,
  push,
  telegram: false,
  email: false,
})

const settingsFixture = (overrides: Partial<ChannelSettings> = {}): ChannelSettings => ({
  channels: {
    push: { available: true, reason: null },
    telegram: { available: false, reason: "not_configured" },
    email: { available: true, reason: null },
  },
  preferences: KINDS.map((kind) => preference(kind)),
  quietHours: { enabled: true, start: "22:00", end: "08:00", timezone: "Europe/Berlin" },
  push: {
    publicKey,
    subscriptions: [
      {
        id: deviceOneId,
        label: "MacBook",
        createdAt: "2026-11-01T00:00:00.000Z",
        lastSeenAt: "2026-11-28T00:00:00.000Z",
      },
      {
        id: deviceTwoId,
        label: "Pixel",
        createdAt: "2026-11-02T00:00:00.000Z",
        lastSeenAt: "2026-11-28T00:00:00.000Z",
      },
    ],
  },
  telegram: { linked: false, username: null },
  digestHour: "08:00",
  ...overrides,
})

const allPushDisabled = (): ChannelSettings =>
  settingsFixture({ preferences: KINDS.map((kind) => preference(kind, false)) })

const telegramAvailable = (): ChannelSettings =>
  settingsFixture({ channels: { ...settingsFixture().channels, telegram: { available: true, reason: null } } })

const setNotification = (
  permission: NotificationPermission,
  requestPermission: () => Promise<NotificationPermission>,
): void => {
  Object.defineProperty(globalThis, "Notification", {
    configurable: true,
    writable: true,
    value: { permission, requestPermission },
  })
}

const fakeSubscription = (endpoint: string): PushSubscription =>
  ({
    endpoint,
    toJSON: () => ({ endpoint, keys: { p256dh: "p256dh-value", auth: "auth-value" } }),
    unsubscribe: async () => true,
  }) as unknown as PushSubscription

type PushManagerStub = {
  getSubscription: () => Promise<PushSubscription | null>
  subscribe: (options: PushSubscriptionOptionsInit) => Promise<PushSubscription>
}

const setServiceWorker = (pushManager: PushManagerStub): void => {
  Object.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    value: { ready: Promise.resolve({ pushManager }) },
  })
}

type FetchMock = ReturnType<typeof installApiMock>

const requestCalls = (fetchMock: FetchMock, method: string, path: string): Request[] =>
  fetchMock.mock.calls
    .map(([request]) => request)
    .filter(
      (request) =>
        request.method.toUpperCase() === method &&
        new URL(request.url, "http://localhost").pathname === path,
    )

const readBody = async (request: Request): Promise<unknown> => request.json() as Promise<unknown>

afterEach(() => {
  Reflect.deleteProperty(globalThis, "Notification")
  Reflect.deleteProperty(navigator, "serviceWorker")
  window.history.replaceState(null, "", "/")
})

describe("NotificationSettingsPage", () => {
  it("renders four event groups instead of the matrix", async () => {
    await i18n.changeLanguage("ru")
    setNotification("denied", vi.fn(async (): Promise<NotificationPermission> => "denied"))
    installApiMock({ "GET /api/channels": () => jsonResponse(settingsFixture()) })

    renderNotificationSettings()

    expect(await screen.findByRole("heading", { name: "Настройки уведомлений" })).toBeInTheDocument()
    expect(screen.getByText("Настройки / уведомления")).toBeInTheDocument()
    const nav = screen.getByRole("navigation", { name: "Разделы настроек" })
    expect(within(nav).getByRole("link", { name: "Общие" })).toHaveAttribute("href", "/settings")
    expect(within(nav).getByRole("link", { name: "Уведомления" })).toHaveAttribute(
      "href",
      "/settings/notifications",
    )
    expect(within(nav).getByRole("link", { name: "Уведомления" })).toHaveAttribute(
      "aria-current",
      "page",
    )
    expect(within(nav).getByRole("link", { name: "Общие" })).not.toHaveAttribute(
      "aria-current",
    )
    expect(screen.queryByRole("table")).toBeNull()
    expect(document.querySelector(".p-channels__matrix-scroll")).toBeNull()

    const groups = await screen.findAllByRole("group")
    expect(groups).toHaveLength(4)
    for (const name of ["Вопрос", "Приёмка", "Проверка не прошла", "Раннер офлайн"]) {
      expect(screen.getByRole("group", { name })).toBeInTheDocument()
    }
  })

  it("locks in-app on in every event group", async () => {
    await i18n.changeLanguage("ru")
    setNotification("denied", vi.fn(async (): Promise<NotificationPermission> => "denied"))
    installApiMock({ "GET /api/channels": () => jsonResponse(settingsFixture()) })

    renderNotificationSettings()

    const groups = await screen.findAllByRole("group")
    expect(groups).toHaveLength(4)
    for (const group of groups) {
      const inApp = within(group).getByRole("checkbox", { name: "В приложении" })
      expect(inApp).toBeChecked()
      expect(inApp).toBeDisabled()
      expect(within(group).getByText("Всегда включено")).toBeInTheDocument()
    }
  })

  it("saves an editable channel preference", async () => {
    await i18n.changeLanguage("ru")
    setNotification("denied", vi.fn(async (): Promise<NotificationPermission> => "denied"))
    const fixture = telegramAvailable()
    const bodies: unknown[] = []
    const fetchMock = installApiMock({
      "GET /api/channels": () => jsonResponse(fixture),
      "PATCH /api/channels": async (request: Request) => {
        bodies.push(await readBody(request))
        return jsonResponse({
          ...fixture,
          preferences: fixture.preferences.map((entry) =>
            entry.kind === "gate_failed" ? { ...entry, telegram: true } : entry,
          ),
        })
      },
    })
    const user = userEvent.setup()
    renderNotificationSettings()

    const group = await screen.findByRole("group", { name: "Проверка не прошла" })
    const telegram = within(group).getByRole("checkbox", { name: "Telegram" })
    expect(telegram).not.toBeChecked()
    await user.click(telegram)

    await waitFor(() => {
      expect(bodies).toEqual([
        { preferences: [{ kind: "gate_failed", channel: "telegram", enabled: true }] },
      ])
    })
    expect(
      within(screen.getByRole("group", { name: "Проверка не прошла" })).getByRole("checkbox", {
        name: "Telegram",
      }),
    ).toBeChecked()
    expect(requestCalls(fetchMock, "PATCH", "/api/channels")).toHaveLength(1)
  })

  it("rolls back a failed preference PATCH", async () => {
    await i18n.changeLanguage("ru")
    setNotification("denied", vi.fn(async (): Promise<NotificationPermission> => "denied"))
    let resolveFailure: (response: Response) => void = () => undefined
    const failure = new Promise<Response>((resolve) => {
      resolveFailure = resolve
    })
    installApiMock({
      "GET /api/channels": () => jsonResponse(settingsFixture()),
      "PATCH /api/channels": () => failure,
    })
    const user = userEvent.setup()
    renderNotificationSettings()

    const email = (): HTMLElement =>
      within(screen.getByRole("group", { name: "Приёмка" })).getByRole("checkbox", {
        name: "Email",
      })
    expect(await screen.findByRole("group", { name: "Приёмка" })).toBeInTheDocument()
    expect(email()).not.toBeChecked()
    await user.click(email())
    await waitFor(() => {
      expect(email()).toBeChecked()
    })

    resolveFailure(jsonResponse({ code: "INTERNAL", message: "boom" }, 500))

    expect(await screen.findByRole("alert")).toHaveTextContent("Не удалось сохранить настройку")
    await waitFor(() => {
      expect(email()).not.toBeChecked()
    })
  })

  it("disables a channel the server has not configured", async () => {
    await i18n.changeLanguage("ru")
    setNotification("denied", vi.fn(async (): Promise<NotificationPermission> => "denied"))
    installApiMock({ "GET /api/channels": () => jsonResponse(settingsFixture()) })

    renderNotificationSettings()

    const groups = await screen.findAllByRole("group")
    expect(groups).toHaveLength(4)
    for (const group of groups) {
      expect(within(group).getByRole("checkbox", { name: "Telegram" })).toBeDisabled()
    }
    expect(screen.getByText("Не настроено на сервере")).toBeInTheDocument()
  })

  it("saves quiet hours through the channel settings route", async () => {
    await i18n.changeLanguage("ru")
    setNotification("denied", vi.fn(async (): Promise<NotificationPermission> => "denied"))
    const fixture = settingsFixture()
    const bodies: unknown[] = []
    const fetchMock = installApiMock({
      "GET /api/channels": () => jsonResponse(fixture),
      "PATCH /api/channels": async (request: Request) => {
        const body = (await readBody(request)) as { quietHours?: Partial<ChannelSettings["quietHours"]> }
        bodies.push(body)
        return jsonResponse({
          ...fixture,
          quietHours: { ...fixture.quietHours, ...(body.quietHours ?? {}) },
        })
      },
    })
    renderNotificationSettings()

    const start = await screen.findByLabelText("Начало")
    fireEvent.change(start, { target: { value: "23:00" } })

    await waitFor(() => {
      expect(screen.getByLabelText("Начало")).toHaveValue("23:00")
    })
    expect(bodies).toEqual([{ quietHours: { start: "23:00" } }])
    expect(requestCalls(fetchMock, "PATCH", "/api/channels")).toHaveLength(1)
  })

  it("renders quiet hours with the effective zone", async () => {
    await i18n.changeLanguage("ru")
    setNotification("denied", vi.fn(async (): Promise<NotificationPermission> => "denied"))
    installApiMock({ "GET /api/channels": () => jsonResponse(settingsFixture()) })

    renderNotificationSettings()

    const quietHours = await screen.findByRole("switch", { name: "Тихие часы" })
    expect(quietHours).toHaveAttribute("aria-checked", "true")
    expect(screen.getByLabelText("Начало")).toHaveValue("22:00")
    expect(screen.getByLabelText("Конец")).toHaveValue("08:00")
    expect(screen.getByText(/одним дайджестом в 08:00/)).toBeInTheDocument()
    expect(
      screen.getByText("Тихие часы считаются в часовом поясе Europe/Berlin."),
    ).toBeInTheDocument()
  })

  it("offers no time-zone control and never writes the profile", async () => {
    await i18n.changeLanguage("ru")
    setNotification("denied", vi.fn(async (): Promise<NotificationPermission> => "denied"))
    const fetchMock = installApiMock({ "GET /api/channels": () => jsonResponse(settingsFixture()) })

    renderNotificationSettings()

    expect(await screen.findByRole("heading", { name: "Настройки уведомлений" })).toBeInTheDocument()
    await screen.findAllByRole("group")
    expect(screen.queryByRole("button", { name: /Часовой пояс/ })).toBeNull()
    const link = screen.getByRole("link", { name: "Изменить в настройках" })
    expect(link).toHaveAttribute("href", "/settings")
    expect(requestCalls(fetchMock, "PATCH", "/api/auth/me")).toHaveLength(0)
  })

  it("deletes a device and keeps it on a failed DELETE", async () => {
    await i18n.changeLanguage("ru")
    setNotification("denied", vi.fn(async (): Promise<NotificationPermission> => "denied"))
    let secondDeletes = 0
    const fetchMock = installApiMock({
      "GET /api/channels": () => jsonResponse(settingsFixture()),
      [`DELETE /api/channels/push/subscriptions/${deviceOneId}`]: () =>
        jsonResponse({ removed: true }),
      [`DELETE /api/channels/push/subscriptions/${deviceTwoId}`]: () => {
        secondDeletes += 1
        return secondDeletes === 1
          ? jsonResponse({ code: "INTERNAL", message: "boom" }, 500)
          : jsonResponse({ removed: true })
      },
    })
    const user = userEvent.setup()
    renderNotificationSettings()

    await screen.findByText("MacBook")
    await user.click(screen.getAllByRole("button", { name: "Удалить устройство" })[0] as HTMLElement)

    await waitFor(() => {
      expect(screen.queryByText("MacBook")).toBeNull()
    })
    expect(requestCalls(fetchMock, "DELETE", `/api/channels/push/subscriptions/${deviceOneId}`)).toHaveLength(1)

    await user.click(screen.getByRole("button", { name: "Удалить устройство" }))

    expect(await screen.findByRole("alert")).toHaveTextContent("Не удалось удалить устройство")
    expect(screen.getByText("Pixel")).toBeInTheDocument()
    expect(screen.getAllByRole("button", { name: "Удалить устройство" })).toHaveLength(1)

    await user.click(screen.getByRole("button", { name: "Удалить устройство" }))

    expect(await screen.findByText("Устройств пока нет")).toBeInTheDocument()
    expect(
      requestCalls(fetchMock, "DELETE", `/api/channels/push/subscriptions/${deviceTwoId}`),
    ).toHaveLength(2)
  })

  it("requests permission once and subscribes only when granted", async () => {
    await i18n.changeLanguage("ru")
    const deniedRequest = vi.fn(async (): Promise<NotificationPermission> => "denied")
    setNotification("denied", deniedRequest)
    const deniedMock = installApiMock({ "GET /api/channels": () => jsonResponse(allPushDisabled()) })
    const deniedView = renderNotificationSettings()

    const escalationPush = async (): Promise<HTMLElement> =>
      within(await screen.findByRole("group", { name: "Вопрос" })).getByRole("checkbox", {
        name: "Push",
      })
    await escalationPush()
    const user = userEvent.setup()
    await user.click(await escalationPush())
    expect(deniedRequest).not.toHaveBeenCalled()
    expect(requestCalls(deniedMock, "POST", "/api/channels/push/subscriptions")).toHaveLength(0)
    expect(
      screen.getByText("Push выключен в браузере. Разрешите уведомления в настройках сайта."),
    ).toBeInTheDocument()
    deniedView.unmount()

    const grantedRequest = vi.fn(async (): Promise<NotificationPermission> => "granted")
    setNotification("default", grantedRequest)
    const subscription = fakeSubscription("https://fcm.googleapis.com/fcm/send/device-token")
    const subscribe = vi.fn(
      async (_options: PushSubscriptionOptionsInit) => subscription,
    )
    setServiceWorker({ getSubscription: async () => null, subscribe })
    const grantedMock = installApiMock({
      "GET /api/channels": () => jsonResponse(allPushDisabled()),
      "POST /api/channels/push/subscriptions": () =>
        jsonResponse(
          {
            id: "00000000-0000-4000-8000-000000000023",
            label: "Этот браузер",
            createdAt: "2026-11-28T00:00:00.000Z",
            lastSeenAt: "2026-11-28T00:00:00.000Z",
          },
          201,
        ),
      "PATCH /api/channels": () =>
        jsonResponse(settingsFixture({ preferences: KINDS.map((kind) => preference(kind)) })),
    })
    const grantedView = renderNotificationSettings()

    await user.click(await escalationPush())

    await waitFor(() => {
      expect(grantedRequest).toHaveBeenCalledTimes(1)
    })
    expect(subscribe).toHaveBeenCalledTimes(1)
    const subscribeOptions = subscribe.mock.calls[0]?.[0]
    expect(subscribeOptions?.userVisibleOnly).toBe(true)
    expect(subscribeOptions?.applicationServerKey).toBeInstanceOf(Uint8Array)
    const applicationServerKey = subscribeOptions?.applicationServerKey
    if (!(applicationServerKey instanceof Uint8Array)) throw new Error("expected a key buffer")
    expect(applicationServerKey).toHaveLength(65)
    expect(
      screen.queryByText("Push выключен в браузере. Разрешите уведомления в настройках сайта."),
    ).toBeNull()

    await waitFor(() => {
      expect(
        requestCalls(grantedMock, "POST", "/api/channels/push/subscriptions"),
      ).toHaveLength(1)
    })
    const postBody = await readBody(
      requestCalls(grantedMock, "POST", "/api/channels/push/subscriptions")[0] as Request,
    )
    expect(postBody).toEqual({
      endpoint: "https://fcm.googleapis.com/fcm/send/device-token",
      keys: { p256dh: "p256dh-value", auth: "auth-value" },
      label: "Этот браузер",
    })
    await waitFor(() => {
      expect(requestCalls(grantedMock, "PATCH", "/api/channels")).toHaveLength(1)
    })
    expect(
      await readBody(requestCalls(grantedMock, "PATCH", "/api/channels")[0] as Request),
    ).toEqual({ preferences: [{ kind: "escalation", channel: "push", enabled: true }] })
    grantedView.unmount()

    const refusedRequest = vi.fn(async (): Promise<NotificationPermission> => "denied")
    setNotification("default", refusedRequest)
    const refusedMock = installApiMock({ "GET /api/channels": () => jsonResponse(allPushDisabled()) })
    const refusedView = renderNotificationSettings()
    await user.click(await escalationPush())

    expect(
      await screen.findByText("Push выключен в браузере. Разрешите уведомления в настройках сайта."),
    ).toBeInTheDocument()
    expect(refusedRequest).toHaveBeenCalledTimes(1)
    expect(requestCalls(refusedMock, "POST", "/api/channels/push/subscriptions")).toHaveLength(0)
    refusedView.unmount()
  })

  it("links Telegram and unlinks it", async () => {
    await i18n.changeLanguage("ru")
    setNotification("denied", vi.fn(async (): Promise<NotificationPermission> => "denied"))
    const linkCode = {
      code: "ABCD2345",
      deepLink: "https://t.me/intentra_test_bot?start=ABCD2345",
      expiresAt: "2026-11-28T12:10:00.000Z",
    }
    const unlinked = installApiMock({
      "GET /api/channels": () => jsonResponse(telegramAvailable()),
      "POST /api/channels/telegram/link": () => jsonResponse(linkCode),
    })
    const user = userEvent.setup()
    const view = renderNotificationSettings()

    await user.click(await screen.findByRole("button", { name: "Подключить Telegram" }))
    expect(await screen.findByText("ABCD2345")).toBeInTheDocument()
    expect(screen.getByRole("link", { name: linkCode.deepLink })).toHaveAttribute(
      "href",
      linkCode.deepLink,
    )
    expect(screen.getByText("Код действует 10 минут")).toBeInTheDocument()
    expect(requestCalls(unlinked, "POST", "/api/channels/telegram/link")).toHaveLength(1)
    view.unmount()

    const deleteMock = installApiMock({
      "GET /api/channels": () =>
        jsonResponse({
          ...telegramAvailable(),
          telegram: { linked: true, username: "ada" },
        }),
      "DELETE /api/channels/telegram/link": () =>
        jsonResponse({ linked: false, username: null }),
    })
    renderNotificationSettings()

    expect(await screen.findByText("@ada")).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "Отключить" }))
    expect(await screen.findByRole("button", { name: "Подключить Telegram" })).toBeInTheDocument()
    expect(requestCalls(deleteMock, "DELETE", "/api/channels/telegram/link")).toHaveLength(1)
  })
})
