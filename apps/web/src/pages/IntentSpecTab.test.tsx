import { screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"
import { i18n } from "../i18n"
import { installApiMock, jsonResponse } from "../test/apiMock"
import {
  acceptanceEvidence,
  buildEvidence,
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

const routes = (evidence: unknown = acceptanceEvidence) => ({
  "GET /api/auth/me": () => jsonResponse(user),
  "GET /api/me/context": () => jsonResponse(meContext),
  [`GET /api/intents/${intentId}`]: () => jsonResponse(intentDetail),
  [`GET /api/intents/${intentId}/overview`]: () => jsonResponse(intentOverview),
  [`GET /api/intents/${intentId}/messages`]: () => jsonResponse(intentMessageList),
  [`GET /api/intents/${intentId}/memory`]: () => jsonResponse(intentMemory),
  [`GET /api/intents/${intentId}/spec`]: () => jsonResponse(specBundle),
  [`GET /api/intents/${intentId}/spec/versions`]: () => jsonResponse(specVersionList),
  [`GET /api/intents/${intentId}/evidence`]: () => jsonResponse(evidence),
})

describe("IntentSpecTab", () => {
  it("switches the metadata to the selected spec version and labels the latest body", async () => {
    await i18n.changeLanguage("ru")
    installApiMock(routes())
    const userEventApi = userEvent.setup()
    renderApp(`/intents/${intentId}/spec`)

    expect(await screen.findByText("Текст последней версии (v2)")).toBeInTheDocument()
    expect(await screen.findByText("aa".repeat(32))).toBeInTheDocument()
    expect(screen.getByText(/# Спека/)).toBeInTheDocument()

    await userEventApi.click(screen.getByRole("button", { name: /Версия/ }))
    await userEventApi.click(screen.getByRole("option", { name: "v1" }))

    expect(await screen.findByText("bb".repeat(32))).toBeInTheDocument()
    expect(screen.getByText("Заменена")).toBeInTheDocument()
    expect(screen.getByText("Выбрана версия v1")).toBeInTheDocument()
    expect(screen.getByText("Текст последней версии (v2)")).toBeInTheDocument()
    expect(screen.getByText("AC 1 · DoD 1")).toBeInTheDocument()
  })

  it("never reports a pass when the acceptance source is the spec bundle", async () => {
    await i18n.changeLanguage("ru")
    installApiMock(routes(buildEvidence))
    renderApp(`/intents/${intentId}/spec`)

    expect(await screen.findByText("Проверка ещё не пройдена")).toBeInTheDocument()
    expect(screen.getByText("Интент создаётся и хранится.")).toBeInTheDocument()
    expect(screen.getAllByText("Не проверено").length).toBeGreaterThan(0)
    expect(screen.queryByText("Пройден")).toBeNull()
    expect(screen.queryByText("Выполнен")).toBeNull()
  })

  it("tells the user when the spec is not generated yet", async () => {
    await i18n.changeLanguage("ru")
    installApiMock({
      ...routes(),
      [`GET /api/intents/${intentId}/spec`]: () =>
        jsonResponse({ code: "NOT_FOUND", message: "Spec not found" }, 404),
    })
    renderApp(`/intents/${intentId}/spec`)

    expect(await screen.findByText("Спека ещё не сгенерирована.")).toBeInTheDocument()
  })
})
