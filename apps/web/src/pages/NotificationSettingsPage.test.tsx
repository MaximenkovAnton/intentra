import type { ChannelPreference, ChannelSettings, NotificationKind } from "@intentra/contracts"
import { configure, fireEvent, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"
import { i18n } from "../i18n"
import { installApiMock, jsonResponse } from "../test/apiMock"
import { renderWithProviders } from "../test/render"
import { NotificationSettingsPage } from "./NotificationSettingsPage"

configure({ asyncUtilTimeout: 5_000 })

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
  it("renders the channel matrix, quiet hours and permission states", async () => {
    await i18n.changeLanguage("ru")
    setNotification("denied", vi.fn(async (): Promise<NotificationPermission> => "denied"))
    installApiMock({ "GET /api/channels": () => jsonResponse(settingsFixture()) })

    renderWithProviders(<NotificationSettingsPage />)

    expect(await screen.findByRole("heading", { name: "Каналы уведомлений" })).toBeInTheDocument()
    await screen.findByRole("switch", { name: "Требуется ответ: Push" })
    expect(within(screen.getByRole("table")).getAllByRole("switch")).toHaveLength(12)
    expect(screen.getAllByText("Включено")).toHaveLength(4)
    expect(screen.getByLabelText("Начало")).toHaveValue("22:00")
    expect(screen.getByLabelText("Конец")).toHaveValue("08:00")
    expect(screen.getByRole("button", { name: /Часовой пояс/ })).toHaveTextContent("Europe/Berlin")
    expect(
      screen.getByText("Push выключен в браузере. Разрешите уведомления в настройках сайта."),
    ).toBeInTheDocument()
    expect(screen.getByText("Не настроено на сервере")).toBeInTheDocument()
    expect(screen.getAllByRole("button", { name: "Удалить устройство" })).toHaveLength(2)
    expect(screen.getByRole("switch", { name: "Требуется ответ: Telegram" })).toBeDisabled()
    expect(screen.getByRole("switch", { name: "Требуется ответ: Push" })).toHaveAttribute(
      "aria-checked",
      "true",
    )
    expect(screen.getByRole("link", { name: "Открыть уведомления" })).toHaveAttribute(
      "href",
      "/notifications",
    )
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
    renderWithProviders(<NotificationSettingsPage />)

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

  it("saves a toggle, rolls back a failed PATCH and saves the zone through the profile route", async () => {
    await i18n.changeLanguage("ru")
    setNotification("granted", vi.fn(async (): Promise<NotificationPermission> => "granted"))
    const channelBodies: unknown[] = []
    const profileBodies: unknown[] = []
    const failingSettings = settingsFixture()
    let resolveFailure: (response: Response) => void = () => undefined
    const failure = new Promise<Response>((resolve) => {
      resolveFailure = resolve
    })
    const fetchMock = installApiMock({
      "GET /api/channels": () => jsonResponse(failingSettings),
      "PATCH /api/channels": async (request: Request) => {
        const body = await readBody(request)
        channelBodies.push(body)
        if (channelBodies.length === 1) {
          return failure
        }
        return jsonResponse({
          ...failingSettings,
          quietHours: { ...failingSettings.quietHours, start: "23:00" },
        })
      },
      "PATCH /api/auth/me": async (request: Request) => {
        const body = await readBody(request)
        profileBodies.push(body)
        return jsonResponse({
          id: "00000000-0000-4000-8000-000000000002",
          email: "ada@example.com",
          name: "Ada Lovelace",
          avatarUrl: null,
          locale: "ru",
          isAdmin: false,
          theme: "dark",
          timezone: "Asia/Tokyo",
          activeProject: "alpha",
        })
      },
    })
    const user = userEvent.setup()
    renderWithProviders(<NotificationSettingsPage />)

    const gateSwitch = await screen.findByRole("switch", { name: "Гейт не пройден: Push" })
    expect(gateSwitch).toHaveAttribute("aria-checked", "true")
    await user.click(gateSwitch)
    await waitFor(() => {
      expect(screen.getByRole("switch", { name: "Гейт не пройден: Push" })).toHaveAttribute(
        "aria-checked",
        "false",
      )
    })
    resolveFailure(jsonResponse({ code: "INTERNAL", message: "boom" }, 500))

    expect(await screen.findByRole("alert")).toHaveTextContent("Не удалось сохранить настройку")
    await waitFor(() => {
      expect(screen.getByRole("switch", { name: "Гейт не пройден: Push" })).toHaveAttribute(
        "aria-checked",
        "true",
      )
    })
    expect(channelBodies[0]).toEqual({
      preferences: [{ kind: "gate_failed", channel: "push", enabled: false }],
    })

    fireEvent.change(screen.getByLabelText("Начало"), { target: { value: "23:00" } })
    await waitFor(() => {
      expect(screen.getByLabelText("Начало")).toHaveValue("23:00")
    })
    expect(channelBodies[1]).toEqual({ quietHours: { start: "23:00" } })

    await user.click(screen.getByRole("button", { name: /Часовой пояс/ }))
    await user.click(await screen.findByRole("option", { name: "Asia/Tokyo" }))
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Часовой пояс/ })).toHaveTextContent("Asia/Tokyo")
    })
    expect(profileBodies).toEqual([{ timezone: "Asia/Tokyo" }])
    for (const body of channelBodies) {
      expect(body).not.toHaveProperty("timezone")
    }
    expect(requestCalls(fetchMock, "PATCH", "/api/channels")).toHaveLength(2)
    expect(requestCalls(fetchMock, "PATCH", "/api/auth/me")).toHaveLength(1)
  })

  it("requests permission once and subscribes only when granted", async () => {
    await i18n.changeLanguage("ru")
    const deniedRequest = vi.fn(async (): Promise<NotificationPermission> => "denied")
    setNotification("denied", deniedRequest)
    const deniedMock = installApiMock({ "GET /api/channels": () => jsonResponse(allPushDisabled()) })
    const deniedView = renderWithProviders(<NotificationSettingsPage />)

    await screen.findByRole("switch", { name: "Требуется ответ: Push" })
    const user = userEvent.setup()
    await user.click(screen.getByRole("switch", { name: "Требуется ответ: Push" }))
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
    const grantedView = renderWithProviders(<NotificationSettingsPage />)

    await screen.findByRole("switch", { name: "Требуется ответ: Push" })
    await user.click(screen.getByRole("switch", { name: "Требуется ответ: Push" }))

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
    grantedView.unmount()

    const refusedRequest = vi.fn(async (): Promise<NotificationPermission> => "denied")
    setNotification("default", refusedRequest)
    const refusedMock = installApiMock({ "GET /api/channels": () => jsonResponse(allPushDisabled()) })
    const refusedView = renderWithProviders(<NotificationSettingsPage />)
    await screen.findByRole("switch", { name: "Требуется ответ: Push" })
    await user.click(screen.getByRole("switch", { name: "Требуется ответ: Push" }))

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
    const view = renderWithProviders(<NotificationSettingsPage />)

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
    renderWithProviders(<NotificationSettingsPage />)

    expect(await screen.findByText("@ada")).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "Отключить" }))
    expect(await screen.findByRole("button", { name: "Подключить Telegram" })).toBeInTheDocument()
    expect(requestCalls(deleteMock, "DELETE", "/api/channels/telegram/link")).toHaveLength(1)
  })
})
