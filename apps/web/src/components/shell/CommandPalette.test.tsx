import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import type { UserEvent } from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"
import { i18n } from "../../i18n"
import type { RouteHandler } from "../../test/apiMock"
import { installApiMock, jsonResponse, requestJson } from "../../test/apiMock"
import {
  adminMeContext,
  designWorkspace,
  meContext,
  searchResponse,
  today,
  user,
  workView,
} from "../../test/fixtures"
import { renderMiniRouter, SHELL_ROUTES } from "../../test/miniRouter"
import { renderApp } from "../../test/render"
import { AppShell } from "./AppShell"

const PALETTE = "Поиск или команда"
const INPUT = "Поиск или команда"

const mount = async (
  search?: RouteHandler,
  isAdmin = false,
  initialPath = "/overview",
) => {
  const context = isAdmin ? adminMeContext : meContext
  const fetchMock = installApiMock({
    "GET /api/me/context": () => jsonResponse(context),
    "GET /api/auth/me": () => jsonResponse(context.user),
    "GET /api/today": () => jsonResponse(today),
    ...(search === undefined ? {} : { "GET /api/search": search }),
  })
  const user = userEvent.setup()
  const router = await renderMiniRouter(initialPath, () => <AppShell />, SHELL_ROUTES)
  return { user, router, fetchMock }
}

const searchCalls = (fetchMock: ReturnType<typeof installApiMock>) =>
  fetchMock.mock.calls.filter(([request]) => {
    const url = new URL(request.url, "http://localhost")
    return url.pathname === "/api/search"
  })

const openPalette = async (user: UserEvent) => {
  await user.keyboard("{Control>}k{/Control}")
  const dialog = await screen.findByRole("dialog", { name: PALETTE })
  const input = within(dialog).getByRole("combobox", { name: INPUT })
  await waitFor(() => {
    expect(input).toHaveFocus()
  })
  return { dialog, input }
}

describe("CommandPalette", () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it("searches the server after two characters and 150 ms", async () => {
    await i18n.changeLanguage("ru")
    const { user, fetchMock } = await mount((request) => {
      const url = new URL(request.url, "http://localhost")
      expect(url.searchParams.get("q")).toBe("alp")
      expect(url.searchParams.get("limit")).toBe("50")
      return jsonResponse(searchResponse)
    })
    const { dialog, input } = await openPalette(user)

    await user.type(input, "alp")
    await waitFor(() => {
      expect(searchCalls(fetchMock)).toHaveLength(1)
    })

    for (const label of ["Проекты", "Интенты", "Раннеры", "Память"]) {
      expect(within(dialog).getByRole("group", { name: label })).toBeInTheDocument()
    }
    expect(within(dialog).getByRole("option", { name: "Alpha" })).toBeInTheDocument()
    expect(searchCalls(fetchMock)[0]?.[0]).toBeDefined()
  })

  it("closes the palette from its touch-accessible close control", async () => {
    await i18n.changeLanguage("ru")
    const { user } = await mount()
    const { dialog } = await openPalette(user)
    const close = within(dialog).getByRole("button", { name: "Закрыть" })
    expect(close).toHaveClass("p-palette__close")
    await user.click(close)
    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: PALETTE })).toBeNull()
    })
  })

  it("lists work as the first navigation command and opens it", async () => {
    await i18n.changeLanguage("ru")
    const { user, router } = await mount(undefined, false, "/intents")
    const { dialog } = await openPalette(user)

    const navigation = within(dialog).getByRole("group", { name: "Перейти" })
    expect(within(navigation).getAllByRole("option")[0]).toHaveAccessibleName("Работа")
    await user.click(within(navigation).getByRole("option", { name: "Работа" }))
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/work")
    })
  })

  it("lists the agent team command for an instance admin only", async () => {
    await i18n.changeLanguage("ru")
    const admin = await mount(undefined, true)
    await screen.findByRole("button", { name: /Меню пользователя/ })
    const adminPalette = await openPalette(admin.user)
    expect(
      within(adminPalette.dialog).getByRole("option", { name: "Агенты" }),
    ).toBeInTheDocument()

    cleanup()
    const regular = await mount()
    await screen.findByRole("button", { name: /Меню пользователя/ })
    const regularPalette = await openPalette(regular.user)
    expect(
      within(regularPalette.dialog).queryByRole("option", { name: "Агенты" }),
    ).toBeNull()
  })

  it("waits 150 ms of quiet before searching", async () => {
    await i18n.changeLanguage("ru")
    const { user, fetchMock } = await mount(() => jsonResponse(searchResponse))
    const { input } = await openPalette(user)

    vi.useFakeTimers()
    fireEvent.change(input, { target: { value: "alp" } })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(149)
    })
    expect(searchCalls(fetchMock)).toHaveLength(0)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1)
    })
    expect(searchCalls(fetchMock)).toHaveLength(1)
  })

  it("does not search for a single character", async () => {
    await i18n.changeLanguage("ru")
    const { user, fetchMock } = await mount()
    const { dialog, input } = await openPalette(user)

    await user.type(input, "a")
    await new Promise((resolve) => setTimeout(resolve, 300))

    expect(searchCalls(fetchMock)).toHaveLength(0)
    expect(within(dialog).getByRole("option", { name: "Работа" })).toBeInTheDocument()
  })

  it("navigates to the selected project hit", async () => {
    await i18n.changeLanguage("ru")
    const { user, router } = await mount(() => jsonResponse(searchResponse))
    const { dialog, input } = await openPalette(user)

    await user.type(input, "alp")
    const option = await within(dialog).findByRole("option", { name: "Alpha" })
    await user.click(option)

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/intents")
    })
    expect(router.state.location.search).toEqual({ project: "alpha" })
    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: PALETTE })).toBeNull()
    })
  })

  it("keeps the commands when search fails", async () => {
    await i18n.changeLanguage("ru")
    const { user } = await mount(() =>
      jsonResponse({ code: "INTERNAL", message: "search is down" }, 500),
    )
    const { dialog, input } = await openPalette(user)

    await user.type(input, "alp")
    expect(await within(dialog).findByText("Поиск недоступен — доступны команды.")).toBeInTheDocument()
    expect(within(dialog).getByRole("option", { name: "Работа" })).toBeInTheDocument()
    expect(within(dialog).getAllByRole("option").length).toBeGreaterThan(0)
  })

  it("shows the active workspace and scopes search to it", async () => {
    await i18n.changeLanguage("ru")
    let patchBody: unknown
    const fetchMock = installApiMock({
      "GET /api/auth/me": () => jsonResponse(user),
      "GET /api/me/context": () => jsonResponse(meContext),
      "GET /api/workspaces/platform/work": () => jsonResponse(workView),
      "GET /api/workspaces/design/work": () => jsonResponse(workView),
      "GET /api/notifications": () =>
        jsonResponse({ items: [], nextCursor: null, unreadCount: 0 }),
      "GET /api/notifications/unread-count": () => jsonResponse({ count: 0 }),
      "PATCH /api/me/context": async (request) => {
        patchBody = await requestJson<unknown>(request)
        return jsonResponse({ ...meContext, activeWorkspace: designWorkspace })
      },
      "GET /api/search": (request) => {
        const url = new URL(request.url, "http://localhost")
        expect(url.searchParams.get("q")).toBe("Alp")
        expect(url.searchParams.get("workspace")).toBe("platform")
        return jsonResponse(searchResponse)
      },
    })
    const userEventInstance = userEvent.setup()
    renderApp("/work?workspace=platform")

    await screen.findByRole("heading", { name: "Работа", level: 1 })
    const { dialog, input } = await openPalette(userEventInstance)
    expect(within(dialog).getByText("Пространство: Платформа")).toBeInTheDocument()

    await userEventInstance.type(input, "Alp")
    await waitFor(() => {
      expect(searchCalls(fetchMock)).toHaveLength(1)
    })

    await userEventInstance.click(
      await within(dialog).findByRole("option", { name: "Дизайн-система" }),
    )
    await waitFor(() => {
      expect(patchBody).toEqual({ workspaceKey: "design" })
    })
    expect(
      fetchMock.mock.calls.filter(
        ([request]) =>
          request.method === "PATCH" && new URL(request.url, "http://localhost").pathname === "/api/me/context",
      ),
    ).toHaveLength(1)
  })

  it("shows the searching line while the request is in flight", async () => {
    await i18n.changeLanguage("ru")
    const { user } = await mount(() => new Promise<Response>(() => undefined))
    const { dialog, input } = await openPalette(user)

    await user.type(input, "alp")

    expect(await within(dialog).findByText("Ищем…")).toBeInTheDocument()
  })
})
