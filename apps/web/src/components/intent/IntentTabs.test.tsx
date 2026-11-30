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
  [`GET /api/intents/${intentId}/messages`]: () => jsonResponse(intentMessageList),
  [`GET /api/intents/${intentId}/memory`]: () => jsonResponse(intentMemory),
}

describe("IntentTabs", () => {
  it("leaves reserved workspace routes without a selected legacy tab", async () => {
    await i18n.changeLanguage("ru")
    installApiMock(routes)
    renderApp(`/intents/${intentId}/context`)

    expect(
      await screen.findByRole("heading", { name: "Контекст", level: 1 }),
    ).toBeInTheDocument()
    expect(document.querySelectorAll('[role="tab"][aria-selected="true"]')).toHaveLength(0)
    expect(screen.queryByRole("tabpanel")).toBeNull()
    expect(document.getElementById("intent-panel-reserved")?.hasAttribute("aria-labelledby")).toBe(
      false,
    )
    expect(document.getElementById("intent-panel-reserved")).toHaveTextContent(
      "Раздел пока не содержит данных.",
    )
  })

  it("moves between tabs with the arrow keys and keeps one tab selected", async () => {
    await i18n.changeLanguage("ru")
    installApiMock(routes)
    const userEventApi = userEvent.setup()
    const view = renderApp(`/intents/${intentId}`)

    const tablist = await screen.findByRole("tablist", { name: "Разделы интента" })
    const overviewTab = within(tablist).getByRole("tab", { name: "Обзор" })
    const specTab = within(tablist).getByRole("tab", { name: "Спека" })

    expect(overviewTab).toHaveAttribute("aria-selected", "true")
    expect(specTab).toHaveAttribute("aria-selected", "false")

    overviewTab.focus()
    await userEventApi.keyboard("{ArrowRight}")
    expect(specTab).toHaveFocus()
    expect(overviewTab).toHaveAttribute("aria-selected", "true")

    await userEventApi.keyboard("{Enter}")
    await waitFor(() => {
      expect(view.router.state.location.pathname).toBe(`/intents/${intentId}/spec`)
      expect(specTab).toHaveAttribute("aria-selected", "true")
    })
    expect(overviewTab).toHaveAttribute("aria-selected", "false")
    expect(document.querySelectorAll('[role="tab"][aria-selected="true"]')).toHaveLength(1)

    specTab.focus()
    await userEventApi.keyboard("{Home}")
    expect(overviewTab).toHaveFocus()
    await userEventApi.keyboard("{End}")
    expect(within(tablist).getByRole("tab", { name: "Доказательства" })).toHaveFocus()
  })
})
