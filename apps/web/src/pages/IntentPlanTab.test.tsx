import { screen } from "@testing-library/react"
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
  runnerList,
  user,
} from "../test/fixtures"
import { renderApp } from "../test/render"

const planFixture = {
  tasks: [
    {
      id: "web-ui",
      title: "Web UI",
      spec: "Все экраны §10.",
      dependsOn: [],
      paths: ["apps/web/src"],
      acceptance: ["AC-1"],
      reviewLens: "test-reviewer",
    },
  ],
}

const routes = {
  "GET /api/auth/me": () => jsonResponse(user),
  "GET /api/me/context": () => jsonResponse(meContext),
  "GET /api/runners": () => jsonResponse(runnerList),
  [`GET /api/intents/${intentId}`]: () => jsonResponse(intentDetail),
  [`GET /api/intents/${intentId}/overview`]: () => jsonResponse(intentOverview),
  [`GET /api/intents/${intentId}/messages`]: () => jsonResponse(intentMessageList),
  [`GET /api/intents/${intentId}/memory`]: () => jsonResponse(intentMemory),
  [`GET /api/intents/${intentId}/plan`]: () => jsonResponse(planFixture),
  [`GET /api/intents/${intentId}/evidence`]: () => jsonResponse(buildEvidence),
  [`GET /api/intents/${intentId}/acceptance`]: () => jsonResponse(acceptanceEvidence),
}

describe("IntentPlanTab", () => {
  it("reads jobs from the evidence block and never requests the legacy jobs endpoint", async () => {
    await i18n.changeLanguage("ru")
    const fetchMock = installApiMock(routes)
    renderApp(`/intents/${intentId}/plan`)

    expect(await screen.findByText("Web UI")).toBeInTheDocument()
    expect(await screen.findByText("Успешно")).toBeInTheDocument()
    expect(screen.getByText("web-ui")).toBeInTheDocument()
    expect(screen.getByText("build-box")).toBeInTheDocument()

    const jobsCalls = fetchMock.mock.calls.filter(([input]) => {
      const url = new URL(input.url, "http://localhost")
      return input.method === "GET" && url.pathname === `/api/intents/${intentId}/jobs`
    })
    expect(jobsCalls).toHaveLength(0)
  })
})
