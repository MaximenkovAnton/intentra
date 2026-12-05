import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { i18n } from "../i18n"
import { installApiMock, jsonResponse } from "../test/apiMock"
import type { RouteHandler } from "../test/apiMock"
import {
  acceptanceEvidence,
  findingsList,
  intentDetail,
  intentId,
  intentMemory,
  intentMessageList,
  intentOverview,
  meContext,
  planWithTasks,
  researchAcceptanceEvidence,
  reviewJob,
  specBundle,
  user,
  verdict,
} from "../test/fixtures"
import { renderApp } from "../test/render"

const clipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard")
const acceptancePath = `/intents/${intentId}/acceptance`

const intentWithStatus = (status: string): RouteHandler =>
  () => jsonResponse({ ...intentDetail, intent: { ...intentDetail.intent, status } })

const routes = (overrides: Record<string, RouteHandler> = {}): Record<string, RouteHandler> => ({
  "GET /api/auth/me": () => jsonResponse(user),
  "GET /api/me/context": () => jsonResponse(meContext),
  [`GET /api/intents/${intentId}`]: () => jsonResponse(intentDetail),
  [`GET /api/intents/${intentId}/overview`]: () => jsonResponse(intentOverview),
  [`GET /api/intents/${intentId}/messages`]: () => jsonResponse(intentMessageList),
  [`GET /api/intents/${intentId}/memory`]: () => jsonResponse(intentMemory),
  [`GET /api/intents/${intentId}/spec`]: () => jsonResponse(specBundle),
  [`GET /api/intents/${intentId}/evidence`]: () => jsonResponse(acceptanceEvidence),
  [`GET /api/intents/${intentId}/findings`]: () => jsonResponse(findingsList),
  [`GET /api/intents/${intentId}/plan`]: () => jsonResponse(planWithTasks),
  ...overrides,
})

const cellsOf = (element: Element): string[] =>
  Array.from(element.querySelectorAll("td, [data-cell]")).map(
    (cell) => cell.textContent?.trim() ?? "",
  )

const statusCellsOf = (element: Element): Element[] =>
  Array.from(element.querySelectorAll("td, [data-cell]")).filter(
    (cell) => cell.querySelector(".p-badge") !== null,
  )

const rowFor = (element: Element): HTMLElement => element.closest(".p-acceptance__row") as HTMLElement

const findText = (text: string | RegExp): Promise<HTMLElement> =>
  screen.findByText(text, undefined, { timeout: 5000 })

const viewerContext = {
  ...meContext,
  projects: meContext.projects.map((project) =>
    project.key === "alpha" ? { ...project, role: "viewer" } : project,
  ),
}

describe("IntentAcceptanceTab", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("ru")
  })

  afterEach(() => {
    vi.useRealTimers()
    if (clipboard === undefined) {
      Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true })
    } else {
      Object.defineProperty(navigator, "clipboard", clipboard)
    }
  })

  it("orders acceptance rows time first and status right", async () => {
    installApiMock(routes())
    renderApp(acceptancePath)

    const acOne = rowFor(await findText("AC-1"))
    expect(cellsOf(acOne)).toEqual(["—", "AC-1", "Интент создаётся и хранится.", "Пройден"])
    expect(statusCellsOf(acOne)).toHaveLength(1)
    expect(statusCellsOf(acOne)[0]).toHaveTextContent("Пройден")

    const acTwo = rowFor(await findText("AC-2"))
    expect(cellsOf(acTwo)).toEqual(["—", "AC-2", "История интента видна.", "Ожидает"])
    expect(statusCellsOf(acTwo)).toHaveLength(1)
    expect(statusCellsOf(acTwo)[0]).toHaveTextContent("Ожидает")
  })

  it("renders gates with duration first", async () => {
    installApiMock(routes())
    renderApp(acceptancePath)

    const gateRow = rowFor(await findText("tests"))
    expect(cellsOf(gateRow)).toEqual(["00:42", "tests", "Пройден"])
    expect(within(gateRow).getByText("Код выхода: 0")).toBeInTheDocument()
  })

  it("shows the spec with a copyable hash chip", async () => {
    const userEventApi = userEvent.setup()
    const writeText = vi.fn(() => Promise.resolve())
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true })
    installApiMock(routes())
    renderApp(acceptancePath)

    expect(await findText("v1")).toBeInTheDocument()
    expect(await findText("Утверждена")).toBeInTheDocument()

    const sha = specBundle.spec.sha256
    const hash = await screen.findByTitle(sha, {}, { timeout: 5000 })
    expect(hash.textContent).toBe("aaaaaaaa…")
    const chip = hash.closest(".p-codechip") as HTMLElement
    await act(async () => {
      fireEvent.click(within(chip).getByRole("button", { name: "Скопировать" }))
    })
    expect(writeText).toHaveBeenCalledWith(sha)

    expect(screen.queryByText(/# Спека/)).toBeNull()
    await userEventApi.click(screen.getByText("Текст спеки"))
    expect(await findText(/# Спека/)).toBeInTheDocument()
  })

  it("accepts the intent from the acceptance tab", async () => {
    const userEventApi = userEvent.setup()
    let acceptCalls = 0
    let intentStatus = "awaiting_acceptance"
    installApiMock(
      routes({
        [`GET /api/intents/${intentId}`]: () =>
          jsonResponse({ ...intentDetail, intent: { ...intentDetail.intent, status: intentStatus } }),
        [`POST /api/intents/${intentId}/accept`]: () => {
          acceptCalls += 1
          intentStatus = "accepted"
          return jsonResponse({ ...intentDetail.intent, status: "accepted" })
        },
      }),
    )
    renderApp(acceptancePath)

    const acceptButton = await screen.findByRole("button", { name: "Принять" })
    await userEventApi.click(acceptButton)
    await waitFor(() => expect(acceptCalls).toBe(1))
    expect(await findText("Принят")).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole("button", { name: "Принять" })).toBeNull())

    cleanup()
    installApiMock(
      routes({
        [`GET /api/intents/${intentId}`]: intentWithStatus("awaiting_acceptance"),
        "GET /api/me/context": () => jsonResponse(viewerContext),
      }),
    )
    renderApp(acceptancePath)
    expect(await findText("Критерии приёмки")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Принять" })).toBeNull()
  })

  it("shows verdicts with the time from the job", async () => {
    vi.useFakeTimers({ toFake: ["Date"] })
    vi.setSystemTime(new Date("2026-01-01T00:02:00.000Z"))
    const absentJobVerdict = {
      ...verdict,
      id: "00000000-0000-4000-8000-000000000024",
      role: "spec-critic",
      decision: "approve",
      round: 1,
      jobId: "00000000-0000-4000-8000-000000000025",
    }
    installApiMock(
      routes({
        [`GET /api/intents/${intentId}/evidence`]: () =>
          jsonResponse({
            ...acceptanceEvidence,
            jobs: [...acceptanceEvidence.jobs, reviewJob],
            verdicts: [verdict, absentJobVerdict],
          }),
      }),
    )
    renderApp(acceptancePath)

    const reviewRow = rowFor(await findText("test-reviewer"))
    expect(within(reviewRow).getByText("Нужны изменения")).toBeInTheDocument()
    expect(within(reviewRow).getByText("Раунд 2")).toBeInTheDocument()
    expect(within(reviewRow).getByText("2 мин. назад")).toBeInTheDocument()

    const absentRow = rowFor(screen.getByText("spec-critic"))
    expect(within(absentRow).getByText("—")).toBeInTheDocument()
  })

  it("shows review findings in a secondary disclosure", async () => {
    const userEventApi = userEvent.setup()
    installApiMock(routes())
    renderApp(acceptancePath)

    const summary = await findText("Находки ревью")
    expect(screen.queryByText("code-reviewer")).toBeNull()
    expect(screen.queryByText("Вернуть клавиатурный обработчик")).toBeNull()
    expect(screen.queryByText("Блокирует")).toBeNull()

    await userEventApi.click(summary)
    expect(await findText("code-reviewer")).toBeInTheDocument()
    expect(screen.getByText("Вернуть клавиатурный обработчик")).toBeInTheDocument()
    expect(screen.getByText("Блокирует")).toBeInTheDocument()
  })

  it("does not present a failed findings read as no findings", async () => {
    let fail = true
    installApiMock(
      routes({
        [`GET /api/intents/${intentId}`]: intentWithStatus("awaiting_acceptance"),
        [`GET /api/intents/${intentId}/findings`]: () =>
          fail
            ? jsonResponse({ code: "INTERNAL", message: "findings are unavailable" }, 500)
            : jsonResponse(findingsList),
      }),
    )
    renderApp(acceptancePath)

    expect(await screen.findByRole("alert")).toHaveTextContent("Не удалось выполнить запрос")
    expect(screen.queryByRole("button", { name: "Принять" })).toBeNull()

    fail = false
    await userEvent.setup().click(screen.getByRole("button", { name: "Повторить" }))
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull())
    expect(await screen.findByRole("button", { name: "Принять" })).toBeInTheDocument()
  })

  it("shows the research summary, files and report path", async () => {
    installApiMock(
      routes({
        [`GET /api/intents/${intentId}/evidence`]: () =>
          jsonResponse(researchAcceptanceEvidence),
      }),
    )
    renderApp(acceptancePath)

    expect(
      await screen.findByRole("heading", { name: "Результат исследования", level: 2 }),
    ).toBeInTheDocument()
    expect(await findText("Отчёт о веб-поверхностях")).toBeInTheDocument()
    expect(
      screen.getByText("apps/web/src/pages/IntentOfficePage.tsx"),
    ).toBeInTheDocument()
    expect(
      screen.getByText("docs/research/2026-12-05-web-surfaces.md"),
    ).toBeInTheDocument()
  })

  it("hides the DoD table for a research intent", async () => {
    installApiMock(
      routes({
        [`GET /api/intents/${intentId}`]: intentWithStatus("awaiting_acceptance"),
        [`GET /api/intents/${intentId}/evidence`]: () =>
          jsonResponse(researchAcceptanceEvidence),
      }),
    )
    renderApp(acceptancePath)

    await findText("Результат исследования")
    expect(
      screen.queryByRole("heading", { name: "Критерии приёмки", level: 2 }),
    ).toBeNull()
    expect(screen.getByRole("button", { name: "Принять" })).toBeInTheDocument()
  })

  it("renders the research link only when it exists", async () => {
    const reportPath = "docs/research/2026-12-05-web-surfaces.md"
    installApiMock(
      routes({
        [`GET /api/intents/${intentId}/evidence`]: () =>
          jsonResponse(researchAcceptanceEvidence),
      }),
    )
    const first = renderApp(acceptancePath)
    await findText("Результат исследования")
    expect(screen.getByText(reportPath).closest("a")).toBeNull()
    first.unmount()

    installApiMock(
      routes({
        [`GET /api/intents/${intentId}/evidence`]: () =>
          jsonResponse({
            ...researchAcceptanceEvidence,
            research: {
              ...researchAcceptanceEvidence.research,
              prUrl: "https://github.com/acme/repo/pull/7",
            },
          }),
      }),
    )
    renderApp(acceptancePath)
    await findText("Результат исследования")
    expect(screen.getByText(reportPath).closest("a")).toHaveAttribute(
      "href",
      "https://github.com/acme/repo/pull/7",
    )
  })

  it("hides the metrics behind a disclosure", async () => {
    const userEventApi = userEvent.setup()
    installApiMock(routes())
    renderApp(acceptancePath)

    const summary = await findText("Метрики исполнения")
    expect(screen.queryByText("Длительность")).toBeNull()

    await userEventApi.click(summary)
    expect(await findText("Длительность")).toBeInTheDocument()
  })
})
