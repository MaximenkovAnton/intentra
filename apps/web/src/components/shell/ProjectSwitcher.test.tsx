import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import type { UserEvent } from "@testing-library/user-event"
import { describe, expect, it } from "vitest"
import { i18n } from "../../i18n"
import { installApiMock, jsonResponse } from "../../test/apiMock"
import { meContext, today } from "../../test/fixtures"
import { installShellApi } from "../../test/miniRouter"
import { renderApp } from "../../test/render"

const openSwitcher = async (user: UserEvent) => {
  const trigger = await screen.findByRole("button", { name: /Alpha/ })
  await user.click(trigger)
  await screen.findByRole("menu")
  return trigger
}

const authMePatches = (fetchMock: ReturnType<typeof installApiMock>) =>
  fetchMock.mock.calls.filter(([request]) => {
    const url = new URL(request.url, "http://localhost")
    return request.method.toUpperCase() === "PATCH" && url.pathname === "/api/auth/me"
  })

const todayCalls = (fetchMock: ReturnType<typeof installApiMock>) =>
  fetchMock.mock.calls.filter(([request]) => {
    const url = new URL(request.url, "http://localhost")
    return request.method.toUpperCase() === "GET" && url.pathname === "/api/today"
  })

describe("ProjectSwitcher", () => {
  it("persists the active project and keeps the global surface", async () => {
    await i18n.changeLanguage("ru")
    installShellApi()
    const fetchMock = installApiMock({
      "GET /api/me/context": () => jsonResponse(meContext),
      "GET /api/auth/me": () => jsonResponse(meContext.user),
      "GET /api/today": () => jsonResponse(today),
      "PATCH /api/auth/me": () => jsonResponse({ ...meContext.user, activeProject: "beta" }),
    })
    const user = userEvent.setup()
    const view = renderApp("/today")
    await screen.findByRole("heading", { name: "Сегодня", level: 1 })
    const trigger = await openSwitcher(user)

    await user.click(screen.getByRole("menuitem", { name: /Beta/ }))

    await waitFor(() => {
      expect(view.router.state.location.pathname).toBe("/today")
    })
    await screen.findByText("Проект: Beta")
    const patches = authMePatches(fetchMock)
    expect(patches).toHaveLength(1)
    const request = patches[0]?.[0]
    if (request === undefined) throw new Error("expected a PATCH /api/auth/me request")
    const body: unknown = await request.clone().json()
    expect(body).toEqual({ activeProject: "beta" })
    await waitFor(() => {
      expect(todayCalls(fetchMock)).toHaveLength(2)
    })
    expect(trigger).toHaveAttribute("aria-expanded", "false")
    view.unmount()
  })

  it("supports arrow keys, Enter and Escape", async () => {
    await i18n.changeLanguage("ru")
    installShellApi()
    installApiMock({
      "GET /api/me/context": () => jsonResponse(meContext),
      "GET /api/auth/me": () => jsonResponse(meContext.user),
      "GET /api/today": () => jsonResponse(today),
      "PATCH /api/auth/me": () => jsonResponse({ ...meContext.user, activeProject: "beta" }),
    })
    const user = userEvent.setup()
    const view = renderApp("/today")
    await screen.findByRole("heading", { name: "Сегодня", level: 1 })

    const trigger = await screen.findByRole("button", { name: /Alpha/ })
    await user.click(trigger)
    const menu = await screen.findByRole("menu")
    expect(within(menu).getByRole("menuitem", { name: /Beta/ })).toBeInTheDocument()

    await user.keyboard("{ArrowDown}")
    await user.keyboard("{Enter}")
    await screen.findByText("Проект: Beta")

    await user.click(trigger)
    await screen.findByRole("menu")
    await user.keyboard("{Escape}")
    await waitFor(() => {
      expect(screen.queryByRole("menu")).toBeNull()
    })
    expect(trigger).toHaveAttribute("aria-expanded", "false")
    expect(trigger).toHaveFocus()
    view.unmount()
  })
})
