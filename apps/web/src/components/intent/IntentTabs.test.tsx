import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"
import { i18n } from "../../i18n"
import { installApiMock, jsonResponse } from "../../test/apiMock"
import {
  acceptanceEvidence,
  intentDetail,
  intentId,
  intentMemory,
  intentMessageList,
  intentOverview,
  meContext,
  planWithTasks,
  specBundle,
  user,
} from "../../test/fixtures"
import { renderApp } from "../../test/render"

const routes = {
  "GET /api/auth/me": () => jsonResponse(user),
  "GET /api/me/context": () => jsonResponse(meContext),
  [`GET /api/intents/${intentId}`]: () => jsonResponse(intentDetail),
  [`GET /api/intents/${intentId}/overview`]: () => jsonResponse(intentOverview),
  [`GET /api/intents/${intentId}/spec`]: () => jsonResponse(specBundle),
  [`GET /api/intents/${intentId}/evidence`]: () => jsonResponse(acceptanceEvidence),
  [`GET /api/intents/${intentId}/plan`]: () => jsonResponse(planWithTasks),
  [`GET /api/intents/${intentId}/findings`]: () => jsonResponse({ items: [], nextCursor: null }),
  [`GET /api/intents/${intentId}/messages`]: () => jsonResponse(intentMessageList),
  [`GET /api/intents/${intentId}/memory`]: () => jsonResponse(intentMemory),
}

describe("IntentTabs", () => {
  it("renders the four workspace tabs with one selected", async () => {
    await i18n.changeLanguage("ru")
    installApiMock(routes)
    renderApp(`/intents/${intentId}`)

    const tablist = await screen.findByRole("tablist", { name: "Разделы интента" })
    const tabs = within(tablist).getAllByRole("tab")
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      "Обзор",
      "Контекст",
      "Исполнение",
      "Приёмка",
    ])
    expect(document.querySelectorAll('[role="tab"][aria-selected="true"]')).toHaveLength(1)
    expect(document.querySelectorAll('[role="tabpanel"]')).toHaveLength(1)
  })

  it("moves between the four tabs with the arrow keys and Enter", async () => {
    await i18n.changeLanguage("ru")
    installApiMock(routes)
    const userEventApi = userEvent.setup()
    const view = renderApp(`/intents/${intentId}`)

    const tablist = await screen.findByRole("tablist", { name: "Разделы интента" })
    const overviewTab = within(tablist).getByRole("tab", { name: "Обзор" })
    const contextTab = within(tablist).getByRole("tab", { name: "Контекст" })
    const acceptanceTab = within(tablist).getByRole("tab", { name: "Приёмка" })

    overviewTab.focus()
    await userEventApi.keyboard("{ArrowRight}")
    expect(contextTab).toHaveFocus()

    await userEventApi.keyboard("{Enter}")
    await waitFor(() => {
      expect(view.router.state.location.pathname).toBe(`/intents/${intentId}/context`)
    })

    contextTab.focus()
    await userEventApi.keyboard("{End}")
    expect(acceptanceTab).toHaveFocus()
    await userEventApi.keyboard("{Home}")
    expect(overviewTab).toHaveFocus()
    expect(document.querySelectorAll('[role="tab"][aria-selected="true"]')).toHaveLength(1)
  })

  it("leaves the front-office route without a selected workspace tab", async () => {
    await i18n.changeLanguage("ru")
    installApiMock(routes)
    renderApp(`/intents/${intentId}/office`)

    expect(
      await screen.findByRole("heading", { name: "Фронт-офис", level: 2 }),
    ).toBeInTheDocument()
    expect(document.querySelectorAll('[role="tab"][aria-selected="true"]')).toHaveLength(0)
    expect(screen.queryByRole("tabpanel")).toBeNull()
  })
})
