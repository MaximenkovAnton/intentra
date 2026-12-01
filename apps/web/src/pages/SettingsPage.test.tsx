import { configure, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"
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

const requestCalls = (fetchMock: FetchMock, method: string, path: string): Request[] =>
  fetchMock.mock.calls
    .map(([request]) => request)
    .filter(
      (request) =>
        request.method.toUpperCase() === method &&
        new URL(request.url, "http://localhost").pathname === path,
    )

describe("SettingsPage", () => {
  it("renders identity, language, theme and the animation switch", async () => {
    await i18n.changeLanguage("ru")
    installApiMock({ "GET /api/auth/me": () => jsonResponse(user) })
    const view = userEvent.setup()
    renderWithProviders(<SettingsPage />)

    expect(await screen.findByText("Ada Lovelace")).toBeInTheDocument()
    expect(screen.getByText("ada@example.com")).toBeInTheDocument()
    expect(screen.getByText("Администратор интентра")).toBeInTheDocument()
    expect(screen.getByText("Язык")).toBeInTheDocument()
    expect(screen.getByText("Тема")).toBeInTheDocument()
    expect(screen.getByText("Анимация")).toBeInTheDocument()
    expect(screen.getByRole("switch")).toHaveAttribute("aria-checked", "true")
    expect(screen.getByText("Pocket ID")).toBeInTheDocument()
    expect(document.querySelector('input[type="password"]')).toBeNull()
    expect(screen.getAllByRole("button", { name: "Русский" }).length).toBeGreaterThan(0)
    expect(screen.getAllByRole("button", { name: "English" }).length).toBeGreaterThan(0)
    expect(screen.getAllByRole("button", { name: "Светлая" }).length).toBeGreaterThan(0)
    expect(screen.getAllByRole("button", { name: "Тёмная" }).length).toBeGreaterThan(0)
    expect(screen.getAllByRole("button", { name: "Системная" }).length).toBeGreaterThan(0)

    await view.click(screen.getByRole("switch"))
    expect(window.localStorage.getItem("intentra.motion")).toBe("off")
    expect(document.documentElement.dataset.motion).toBe("off")
  })

  it("renders the time zone from the profile", async () => {
    await i18n.changeLanguage("ru")
    installApiMock({ "GET /api/auth/me": () => jsonResponse(user) })
    renderWithProviders(<SettingsPage />)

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
    renderWithProviders(<SettingsPage />)

    await events.click(await screen.findByRole("button", { name: /Часовой пояс/ }))
    await events.click(await screen.findByRole("option", { name: "Asia/Tokyo" }))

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
    renderWithProviders(<SettingsPage />)

    await events.click(await screen.findByRole("button", { name: /Часовой пояс/ }))
    await events.click(await screen.findByRole("option", { name: "Asia/Tokyo" }))

    expect(await screen.findByRole("alert")).toHaveTextContent("Не удалось сохранить часовой пояс")
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Часовой пояс/ })).toHaveTextContent("UTC")
    })
  })

  it("links to the notification settings", async () => {
    await i18n.changeLanguage("ru")
    installApiMock({ "GET /api/auth/me": () => jsonResponse(user) })
    renderWithProviders(<SettingsPage />)

    const link = await screen.findByRole("link", { name: "Настройки уведомлений" })
    expect(link).toHaveAttribute("href", "/settings/notifications")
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
    renderWithProviders(<SettingsPage />)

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
    renderWithProviders(<SettingsPage />)

    expect(await screen.findByText("Доступно обновление")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Обновить" })).toBeInTheDocument()
    updateManager.reset()
  })
})
