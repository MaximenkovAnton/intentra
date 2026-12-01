import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"
import { i18n } from "../i18n"
import { installApiMock, jsonResponse } from "../test/apiMock"
import type { RouteHandler } from "../test/apiMock"
import {
  acceptanceEvidence,
  emptyEvidence,
  escalation,
  escalationId,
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

describe("IntentOverviewTab", () => {
  it("shows the current position from the overview read model", async () => {
    await i18n.changeLanguage("ru")
    installApiMock(routes())
    renderApp(`/intents/${intentId}`)

    expect(await screen.findByText("Сборка завершена")).toBeInTheDocument()

    expect(
      screen.getByRole("heading", { name: "Что уже установлено", level: 2 }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole("heading", { name: "Что происходит сейчас", level: 2 }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole("heading", { name: "Какой шаг ожидается", level: 2 }),
    ).toBeInTheDocument()

    const established = screen.getByRole("region", { name: "Что уже установлено" })
    expect(within(established).getByText("Сборка завершена")).toBeInTheDocument()

    const current = screen.getByRole("region", { name: "Что происходит сейчас" })
    expect(within(current).getByText("Исполнение")).toBeInTheDocument()

    const next = screen.getByRole("region", { name: "Какой шаг ожидается" })
    expect(within(next).getByText("Проверка")).toBeInTheDocument()
  })

  it("answers an open escalation from the overview", async () => {
    await i18n.changeLanguage("ru")
    let answerBody: unknown = null
    installApiMock(
      routes({
        [`POST /api/intents/${intentId}/answer`]: async (request: Request) => {
          answerBody = await request.json()
          return jsonResponse({
            escalation: { ...escalation, status: "answered", answerOption: "sqlite" },
            decision: { ...emptyEvidence.decisions[0], answer: "SQLite" },
          })
        },
      }),
    )
    const userEventApi = userEvent.setup()
    renderApp(`/intents/${intentId}`)

    expect(
      await screen.findByRole("heading", { name: "Какую базу использовать?", level: 3 }),
    ).toBeInTheDocument()
    await userEventApi.click(await screen.findByRole("button", { name: "Ответить" }))

    const dialog = await screen.findByRole("dialog")
    await userEventApi.click(within(dialog).getByRole("radio", { name: "SQLite" }))
    await userEventApi.click(within(dialog).getByRole("button", { name: "Ответить" }))

    await waitFor(() => {
      expect(answerBody).toEqual({ escalationId, optionId: "sqlite" })
    })
  })

  it("answers an escalation with a custom variant from the overview sheet", async () => {
    await i18n.changeLanguage("ru")
    let answerBody: unknown = null
    installApiMock(
      routes({
        [`POST /api/intents/${intentId}/answer`]: async (request: Request) => {
          answerBody = await request.json()
          return jsonResponse({
            escalation: { ...escalation, status: "answered", answerOption: "custom" },
            decision: { ...emptyEvidence.decisions[0], answer: "SQLite с WAL" },
          })
        },
      }),
    )
    const userEventApi = userEvent.setup()
    renderApp(`/intents/${intentId}`)

    await userEventApi.click(await screen.findByRole("button", { name: "Ответить" }))

    const dialog = await screen.findByRole("dialog")
    await userEventApi.click(within(dialog).getByRole("radio", { name: "Свой вариант" }))
    await userEventApi.type(
      within(dialog).getByRole("textbox", { name: "Свой вариант" }),
      "SQLite с WAL",
    )
    await userEventApi.click(within(dialog).getByRole("button", { name: "Ответить" }))

    await waitFor(() => {
      expect(answerBody).toEqual({ escalationId, customAnswer: "SQLite с WAL" })
    })
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull()
    })
    expect(
      screen.queryByRole("article", { name: "Какую базу использовать?" }),
    ).toBeNull()
  })

  it("links to the front office page from the overview", async () => {
    await i18n.changeLanguage("ru")
    installApiMock(routes())
    renderApp(`/intents/${intentId}`)

    const panel = await screen.findByRole("tabpanel")
    const links = within(panel).getAllByRole("link", { name: "Front Office" })
    expect(links).toHaveLength(1)
    expect(links[0]).toHaveAttribute("href", `/intents/${intentId}/office`)
  })

  it("sends acceptance to the acceptance tab", async () => {
    await i18n.changeLanguage("ru")
    installApiMock(
      routes({
        [`GET /api/intents/${intentId}`]: () =>
          jsonResponse({
            ...intentDetail,
            intent: { ...intentDetail.intent, status: "awaiting_acceptance" },
          }),
      }),
    )
    renderApp(`/intents/${intentId}`)

    const link = await screen.findByRole("link", { name: "Проверить результат" })
    expect(link).toHaveAttribute("href", `/intents/${intentId}/acceptance`)
    expect(
      screen.getByText("Проверки завершены. Осталось подтвердить результат."),
    ).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Принять" })).toBeNull()
  })
})
