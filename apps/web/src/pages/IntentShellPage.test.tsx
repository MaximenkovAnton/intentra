import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"
import { i18n } from "../i18n"
import { installApiMock, jsonResponse } from "../test/apiMock"
import {
  acceptanceEvidence,
  intentDetail,
  intentId,
  intentMemory,
  intentMessageList,
  intentOverview,
  meContext,
  specBundle,
  specVersionList,
  user,
} from "../test/fixtures"
import { renderApp } from "../test/render"
import { createWaitingUpdateManager } from "../test/pwaUpdate"

const routes = (status: string, overrides: Record<string, (request: Request) => Response | Promise<Response>> = {}) => ({
  "GET /api/auth/me": () => jsonResponse(user),
  "GET /api/me/context": () => jsonResponse(meContext),
  [`GET /api/intents/${intentId}`]: () =>
    jsonResponse({ ...intentDetail, intent: { ...intentDetail.intent, status } }),
  [`GET /api/intents/${intentId}/overview`]: () => jsonResponse(intentOverview),
  [`GET /api/intents/${intentId}/messages`]: () => jsonResponse(intentMessageList),
  [`GET /api/intents/${intentId}/memory`]: () => jsonResponse(intentMemory),
  [`GET /api/intents/${intentId}/spec`]: () => jsonResponse(specBundle),
  [`GET /api/intents/${intentId}/spec/versions`]: () => jsonResponse(specVersionList),
  [`GET /api/intents/${intentId}/evidence`]: () => jsonResponse(acceptanceEvidence),
  ...overrides,
})

const STATUSES_WITHOUT_REWORK = [
  "clarifying",
  "specified",
  "critiqued",
  "planned",
  "building",
  "verifying",
] as const

describe("IntentShellPage", () => {
  it("resolves the caller role from the me context without the project fan-out", async () => {
    await i18n.changeLanguage("ru")
    const fetchMock = installApiMock(routes("clarifying"))
    renderApp(`/intents/${intentId}`)

    expect(await screen.findByRole("heading", { name: "Хранить интенты", level: 1 })).toBeInTheDocument()

    const paths = fetchMock.mock.calls.map(([input]) => new URL(input.url, "http://localhost").pathname)
    expect(paths.filter((path) => path === "/api/me/context")).toHaveLength(1)
    expect(paths.filter((path) => path === "/api/projects")).toHaveLength(0)
    expect(paths.filter((path) => path.endsWith("/members"))).toHaveLength(0)
  })

  it.each(STATUSES_WITHOUT_REWORK)("offers no rework while the intent is %s", async (status) => {
    await i18n.changeLanguage("ru")
    installApiMock(routes(status))
    renderApp(`/intents/${intentId}`)

    expect(await screen.findByRole("button", { name: "Отменить интент" })).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Отправить на доработку" })).toBeNull()
    expect(screen.queryByRole("button", { name: "Принять" })).toBeNull()
  })

  it("keeps rework and cancel available while the intent awaits acceptance", async () => {
    await i18n.changeLanguage("ru")
    let reworkBody: unknown = null
    let cancelCalls = 0
    installApiMock(
      routes("awaiting_acceptance", {
        [`POST /api/intents/${intentId}/rework`]: async (request: Request) => {
          reworkBody = await request.json()
          return jsonResponse(intentDetail)
        },
        [`POST /api/intents/${intentId}/cancel`]: () => {
          cancelCalls += 1
          return jsonResponse({ ...intentDetail.intent, status: "cancelled" })
        },
      }),
    )
    const userEventApi = userEvent.setup()
    renderApp(`/intents/${intentId}`)

    await userEventApi.click(
      await screen.findByRole("button", { name: "Отправить на доработку" }),
    )
    await userEventApi.type(screen.getByLabelText("Причина доработки"), "Исправить гейт")
    await userEventApi.click(screen.getByRole("button", { name: "Отправить на доработку" }))

    await waitFor(() => {
      expect(reworkBody).toEqual({ reason: "Исправить гейт", target: "build" })
    })

    await userEventApi.click(await screen.findByRole("button", { name: "Отменить интент" }))
    expect(
      await screen.findByText("Отменить интент? Действие необратимо."),
    ).toBeInTheDocument()
    await userEventApi.click(screen.getByRole("button", { name: "Да, отменить" }))
    await waitFor(() => {
      expect(cancelCalls).toBe(1)
    })
  })

  it("defers the update while the rework form has unsaved input", async () => {
    await i18n.changeLanguage("ru")
    installApiMock(routes("awaiting_acceptance"))
    const userEventApi = userEvent.setup()
    renderApp(`/intents/${intentId}`)

    await userEventApi.click(
      await screen.findByRole("button", { name: "Отправить на доработку" }),
    )
    await userEventApi.type(screen.getByLabelText("Причина доработки"), "Исправить гейт")

    const { manager, postMessage } = createWaitingUpdateManager()
    expect(await manager.requestUpdate()).toBe("deferred")
    expect(postMessage).not.toHaveBeenCalled()
  })
})
