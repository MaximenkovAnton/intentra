import { screen, within } from "@testing-library/react"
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
  user,
} from "../test/fixtures"
import { renderApp } from "../test/render"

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

describe("IntentEvidenceTab", () => {
  it("renders the acceptance card read-only on the evidence tab", async () => {
    await i18n.changeLanguage("ru")
    installApiMock(routes)
    renderApp(`/intents/${intentId}/evidence`)

    const card = (await screen.findByText("1 из 2")).closest("section")
    expect(card).not.toBeNull()
    const cardElement = card as HTMLElement
    expect(within(cardElement).getByText("Пройден")).toBeInTheDocument()
    expect(within(cardElement).getByText("Ожидает")).toBeInTheDocument()
    expect(within(cardElement).queryByRole("button", { name: "Принять" })).toBeNull()
  })
})
