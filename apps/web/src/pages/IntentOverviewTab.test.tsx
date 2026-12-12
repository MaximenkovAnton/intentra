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
  workflowList,
} from "../test/fixtures"
import { renderApp } from "../test/render"
import { stageLabelKey } from "./IntentOverviewTab"

const routes = (overrides: Record<string, RouteHandler> = {}) => ({
  "GET /api/auth/me": () => jsonResponse(user),
  "GET /api/me/context": () => jsonResponse(meContext),
  [`GET /api/intents/${intentId}`]: () => jsonResponse(intentDetail),
  [`GET /api/intents/${intentId}/overview`]: () => jsonResponse(intentOverview),
  [`GET /api/intents/${intentId}/evidence`]: () => jsonResponse(acceptanceEvidence),
  [`GET /api/intents/${intentId}/plan`]: () => jsonResponse({ tasks: [] }),
  [`GET /api/intents/${intentId}/memory`]: () => jsonResponse(intentMemory),
  [`GET /api/intents/${intentId}/messages`]: () => jsonResponse(intentMessageList),
  "GET /api/workflows": () => jsonResponse(workflowList),
  ...overrides,
})

const batchId = "00000000-0000-4000-8000-000000000000:1796947200000000000:1"
const batchEscalation = { ...escalation, batchId, kind: "decision" as const }

describe("IntentOverviewTab", () => {
  it("renders the delivery rail from the catalog", async () => {
    await i18n.changeLanguage("ru")
    installApiMock(routes())
    renderApp(`/intents/${intentId}`)

    const established = await screen.findByRole("region", { name: "Что уже установлено" })
    const nodes = within(established).getAllByRole("listitem")
    expect(nodes.map((node) => node.textContent)).toEqual([
      "Приём",
      "Спека",
      "Критик спеки",
      "План",
      "Исполнение",
      "Проверка",
      "Проверка",
      "Приёмка",
    ])
    expect(
      within(established).getByRole("progressbar", { name: "Прогресс по стадиям" }),
    ).toHaveAttribute("aria-valuemax", "8")

    expect(
      screen.getByRole("heading", { name: "Что происходит сейчас", level: 2 }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole("heading", { name: "Какой шаг ожидается", level: 2 }),
    ).toBeInTheDocument()
  })

  it("renders each intent workflow's stage list", async () => {
    await i18n.changeLanguage("ru")
    const counts = {
      "quick-fix": 7,
      bugfix: 8,
      "project-setup": 8,
      research: 4,
    }
    for (const [workflowId, count] of Object.entries(counts)) {
      installApiMock(
        routes({
          [`GET /api/intents/${intentId}`]: () =>
            jsonResponse({
              ...intentDetail,
              intent: { ...intentDetail.intent, workflowId },
            }),
        }),
      )
      const view = renderApp(`/intents/${intentId}`)
      const established = await screen.findByRole("region", { name: "Что уже установлено" })
      const nodes = within(established).getAllByRole("listitem")
      expect(nodes).toHaveLength(count)
      if (workflowId === "research") {
        expect(nodes.map((node) => node.textContent)).toEqual([
          "Приём",
          "Исследование",
          "Проверка",
          "Приёмка",
        ])
        expect(
          within(established).getByRole("progressbar", { name: "Прогресс по стадиям" }),
        ).toHaveAttribute("aria-valuemax", "4")
      }
      view.unmount()
    }
  })

  it("labels the next stage by its own kind", async () => {
    await i18n.changeLanguage("ru")
    installApiMock(
      routes({
        [`GET /api/intents/${intentId}/overview`]: () =>
          jsonResponse({ ...intentOverview, next: { kind: "verify" } }),
      }),
    )
    renderApp(`/intents/${intentId}`)

    const next = await screen.findByRole("region", { name: "Какой шаг ожидается" })
    expect(within(next).getByText("Проверка")).toBeInTheDocument()
    expect(stageLabelKey("verify")).toBe("intent.rail.nodes.verify")
  })

  it("answers an open escalation from the overview", async () => {
    await i18n.changeLanguage("ru")
    let answerBody: unknown = null
    installApiMock(
      routes({
        [`GET /api/intents/${intentId}`]: () =>
          jsonResponse({ ...intentDetail, openEscalations: [batchEscalation] }),
        [`POST /api/intents/${intentId}/answers`]: async (request: Request) => {
          answerBody = await request.json()
          return jsonResponse({
            batchId,
            answers: [
              {
                escalation: { ...batchEscalation, status: "answered", answerOption: "sqlite" },
                decision: { ...emptyEvidence.decisions[0], answer: "SQLite" },
              },
            ],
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
      expect(answerBody).toEqual({ batchId, answers: [{ escalationId, optionId: "sqlite" }] })
    })
  })

  it("answers an escalation with a custom variant from the overview sheet", async () => {
    await i18n.changeLanguage("ru")
    let answerBody: unknown = null
    installApiMock(
      routes({
        [`GET /api/intents/${intentId}`]: () =>
          jsonResponse({ ...intentDetail, openEscalations: [batchEscalation] }),
        [`POST /api/intents/${intentId}/answers`]: async (request: Request) => {
          answerBody = await request.json()
          return jsonResponse({
            batchId,
            answers: [
              {
                escalation: { ...batchEscalation, status: "answered", answerOption: "custom" },
                decision: { ...emptyEvidence.decisions[0], answer: "SQLite с WAL" },
              },
            ],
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
      expect(answerBody).toEqual({
        batchId,
        answers: [{ escalationId, customAnswer: "SQLite с WAL" }],
      })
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
