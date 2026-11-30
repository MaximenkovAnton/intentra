import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import type { UserEvent } from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"
import { i18n } from "../../i18n"
import type { RouteHandler } from "../../test/apiMock"
import { installApiMock, jsonResponse } from "../../test/apiMock"
import { adminMeContext, meContext, searchResponse, today } from "../../test/fixtures"
import { renderMiniRouter, SHELL_ROUTES } from "../../test/miniRouter"
import { AppShell } from "./AppShell"

const PALETTE = "Команда или переход"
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

  it("lists overview as the first navigation command and opens it", async () => {
    await i18n.changeLanguage("ru")
    const { user, router } = await mount(undefined, false, "/intents")
    const { dialog } = await openPalette(user)

    const navigation = within(dialog).getByRole("group", { name: "Перейти" })
    expect(within(navigation).getAllByRole("option")[0]).toHaveAccessibleName("Обзор")
    await user.click(within(navigation).getByRole("option", { name: "Обзор" }))
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/overview")
    })
  })

  it("lists the agent team command for an instance admin only", async () => {
    await i18n.changeLanguage("ru")
    const admin = await mount(undefined, true)
    await screen.findByRole("button", { name: /Меню пользователя/ })
    const adminPalette = await openPalette(admin.user)
    expect(
      within(adminPalette.dialog).getByRole("option", { name: "Команда агентов" }),
    ).toBeInTheDocument()

    cleanup()
    const regular = await mount()
    await screen.findByRole("button", { name: /Меню пользователя/ })
    const regularPalette = await openPalette(regular.user)
    expect(
      within(regularPalette.dialog).queryByRole("option", { name: "Команда агентов" }),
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
    expect(within(dialog).getByRole("option", { name: "Обзор" })).toBeInTheDocument()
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
    expect(within(dialog).getByRole("option", { name: "Обзор" })).toBeInTheDocument()
    expect(within(dialog).getAllByRole("option").length).toBeGreaterThan(0)
  })

  it("shows the searching line while the request is in flight", async () => {
    await i18n.changeLanguage("ru")
    const { user } = await mount(() => new Promise<Response>(() => undefined))
    const { dialog, input } = await openPalette(user)

    await user.type(input, "alp")

    expect(await within(dialog).findByText("Ищем…")).toBeInTheDocument()
  })
})
