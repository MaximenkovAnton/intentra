import { screen, within } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import { i18n } from "../i18n"
import { installApiMock, jsonResponse } from "../test/apiMock"
import type { RouteHandler } from "../test/apiMock"
import {
  acceptanceEvidence,
  intentDetail,
  intentId,
  intentMemory,
  intentMessageList,
  intentOverview,
  meContext,
  user,
} from "../test/fixtures"
import { renderApp } from "../test/render"

const routes = (overrides: Record<string, RouteHandler> = {}) => ({
  "GET /api/auth/me": () => jsonResponse(user),
  "GET /api/me/context": () => jsonResponse(meContext),
  [`GET /api/intents/${intentId}`]: () => jsonResponse(intentDetail),
  [`GET /api/intents/${intentId}/overview`]: () => jsonResponse(intentOverview),
  [`GET /api/intents/${intentId}/evidence`]: () => jsonResponse(acceptanceEvidence),
  [`GET /api/intents/${intentId}/plan`]: () => jsonResponse({ tasks: [] }),
  [`GET /api/intents/${intentId}/memory`]: () => jsonResponse(intentMemory),
  [`GET /api/intents/${intentId}/messages`]: () => jsonResponse(intentMessageList),
  ...overrides,
})

describe("IntentContextTab", () => {
  it("shows the context from the intent detail and decisions", async () => {
    await i18n.changeLanguage("ru")
    installApiMock(routes())
    renderApp(`/intents/${intentId}/context`)

    const panel = await screen.findByRole("tabpanel")
    expect(
      await within(panel).findByText("Нужно хранить интенты и их историю."),
    ).toBeInTheDocument()
    expect(within(panel).getByText("Хранить интенты и историю.")).toBeInTheDocument()
    expect(within(panel).getByText("Интент создаётся")).toBeInTheDocument()
    expect(within(panel).getByText("Список интентов")).toBeInTheDocument()
    expect(within(panel).getByText("Мобильный UI")).toBeInTheDocument()
    expect(within(panel).getByText("Какую базу использовать?")).toBeInTheDocument()
    expect(within(panel).getByText("PostgreSQL")).toBeInTheDocument()
  })

  it("shows the participants instead of the gap", async () => {
    await i18n.changeLanguage("ru")
    installApiMock(routes())
    renderApp(`/intents/${intentId}/context`)

    const panel = await screen.findByRole("tabpanel")
    expect(await within(panel).findByText("Участники")).toBeInTheDocument()
    expect(within(panel).getByText("Владелец")).toBeInTheDocument()
    expect(within(panel).getByText("Ada Lovelace")).toBeInTheDocument()
    expect(within(panel).getByText("Вы")).toBeInTheDocument()
    expect(
      within(panel).queryByText("Полная модель участников появится вместе с Front Office."),
    ).toBeNull()
    expect(within(panel).queryAllByText("Наблюдатели")).toHaveLength(0)
  })

  it("links to the front office page from the context", async () => {
    await i18n.changeLanguage("ru")
    installApiMock(routes())
    renderApp(`/intents/${intentId}/context`)

    const panel = await screen.findByRole("tabpanel")
    const links = within(panel).getAllByRole("link", { name: "Front Office" })
    expect(links).toHaveLength(1)
    expect(links[0]).toHaveAttribute("href", `/intents/${intentId}/office`)
  })

  it("shows the honest empty context instead of a fabricated objective", async () => {
    await i18n.changeLanguage("ru")
    installApiMock(
      routes({
        [`GET /api/intents/${intentId}`]: () => jsonResponse({ ...intentDetail, card: null }),
      }),
    )
    renderApp(`/intents/${intentId}/context`)

    const panel = await screen.findByRole("tabpanel")
    expect(await within(panel).findByText("Контекст ещё не уточнён")).toBeInTheDocument()
    expect(within(panel).queryByText("Хранить интенты и историю.")).toBeNull()
  })
})
