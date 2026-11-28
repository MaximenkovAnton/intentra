import { act, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"
import { i18n } from "../i18n"
import { installApiMock, jsonResponse } from "../test/apiMock"
import {
  acceptanceEvidence,
  escalation,
  intentDetail,
  intentId,
  intentMemory,
  intentMessageList,
  intentOverview,
  isoNow,
  meContext,
  specBundle,
  user,
} from "../test/fixtures"
import { renderApp } from "../test/render"

const contextFor = (role: "owner" | "editor" | "viewer") => ({
  ...meContext,
  activeProject: { ...meContext.activeProject, role },
  projects: meContext.projects.map((project) =>
    project.key === "alpha" ? { ...project, role } : project,
  ),
})

const intentRoutes = (status = "clarifying", role: "owner" | "editor" | "viewer" = "owner") => ({
  "GET /api/auth/me": () => jsonResponse(user),
  "GET /api/me/context": () => jsonResponse(contextFor(role)),
  [`GET /api/intents/${intentId}`]: () =>
    jsonResponse({ ...intentDetail, intent: { ...intentDetail.intent, status } }),
  [`GET /api/intents/${intentId}/overview`]: () => jsonResponse(intentOverview),
  [`GET /api/intents/${intentId}/spec`]: () => jsonResponse(specBundle),
  [`GET /api/intents/${intentId}/evidence`]: () => jsonResponse(acceptanceEvidence),
  [`GET /api/intents/${intentId}/messages`]: () => jsonResponse(intentMessageList),
  [`GET /api/intents/${intentId}/memory`]: () => jsonResponse(intentMemory),
})

const answerResult = {
  escalation: { ...escalation, status: "answered", answerOption: "sqlite", answerNote: "нужен Postgres" },
  decision: {
    id: "00000000-0000-4000-8000-000000000005",
    projectId: "00000000-0000-4000-8000-000000000001",
    intentId,
    question: escalation.question,
    answer: "SQLite",
    rationale: null,
    alternatives: [],
    status: "accepted",
    supersedesId: null,
    authorKind: "user",
    authorId: user.id,
    evidence: null,
    createdAt: isoNow,
  },
}

const delayedResponse = <T,>() => {
  let resolve: (value: T) => void = () => undefined
  const promise = new Promise<T>((res) => {
    resolve = res
  })
  return { promise, resolve }
}

afterEach(() => {
  vi.useRealTimers()
})

describe("IntentOverviewPage", () => {
  it("renders the case file header and sections from the read models", async () => {
    await i18n.changeLanguage("ru")
    installApiMock(intentRoutes())
    renderApp(`/intents/${intentId}`)

    expect(
      await screen.findByRole("heading", { name: "Хранить интенты", level: 1 }),
    ).toBeInTheDocument()
    expect(await screen.findByText("Уточнение")).toBeInTheDocument()
    expect(screen.getAllByText("Alpha").length).toBeGreaterThan(0)
    expect(screen.getByText("Нужно хранить интенты и их историю.")).toBeInTheDocument()
    expect(await screen.findByText("Какую базу использовать?")).toBeInTheDocument()
    expect(await screen.findByText("Утверждена")).toBeInTheDocument()
    expect(await screen.findByText("Intent claim statement")).toBeInTheDocument()
    expect(await screen.findByText("apps/web/src/App.tsx")).toBeInTheDocument()
    expect(screen.getByText("+12")).toBeInTheDocument()
    expect(await screen.findByText("Дальше: Проверка")).toBeInTheDocument()
  })

  it("renders the stage rail at the current stage with the progressbar text", async () => {
    await i18n.changeLanguage("ru")
    installApiMock(intentRoutes())
    renderApp(`/intents/${intentId}`)

    await screen.findByRole("heading", { name: "Хранить интенты", level: 1 })
    await screen.findByRole("progressbar")
    const rail = document.querySelector(".p-stagerail-shell")
    expect(rail).not.toBeNull()
    const railElement = rail as HTMLElement

    const current = railElement.querySelector('[aria-current="step"]')
    expect(current).toHaveTextContent("Исполнение")
    expect(
      within(railElement).getByRole("link", { name: "Исполнение" }),
    ).toHaveAttribute("href", `/intents/${intentId}/build`)

    const progress = screen.getByRole("progressbar")
    expect(progress).toHaveAttribute("aria-valuenow", "5")
    expect(progress).toHaveAttribute("aria-valuetext", "5 из 7: Исполнение")
  })

  it("ticks the now card every second from the job start", async () => {
    await i18n.changeLanguage("ru")
    vi.useFakeTimers({ toFake: ["setInterval", "Date"] })
    vi.setSystemTime(new Date(isoNow))
    const fetchMock = installApiMock(intentRoutes())
    renderApp(`/intents/${intentId}`)

    expect(await screen.findByText("00:00")).toBeInTheDocument()
    expect(screen.getByText(/Последнее событие: /)).toBeInTheDocument()
    expect(
      within(document.querySelector(".p-intent-now") as HTMLElement).getByText("Исполнение"),
    ).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Детали сборки" })).toHaveAttribute(
      "href",
      `/intents/${intentId}/build`,
    )

    const requestsBeforeTick = fetchMock.mock.calls.length
    act(() => {
      vi.advanceTimersByTime(1_000)
    })
    expect(await screen.findByText("00:01")).toBeInTheDocument()
    expect(fetchMock.mock.calls.length).toBe(requestsBeforeTick)
  })

  it("answers an escalation from the sheet and reports the answer", async () => {
    await i18n.changeLanguage("ru")
    let body: unknown = null
    installApiMock({
      ...intentRoutes(),
      [`POST /api/intents/${intentId}/answer`]: async (request: Request) => {
        body = await request.json()
        return jsonResponse(answerResult)
      },
    })
    const userEventApi = userEvent.setup()
    renderApp(`/intents/${intentId}`)

    await screen.findByText("Какую базу использовать?")
    const card = document.querySelector(".p-escalation") as HTMLElement
    await userEventApi.click(await within(card).findByRole("button", { name: "Ответить" }))

    const dialog = await screen.findByRole("dialog", { name: "Какую базу использовать?" })
    expect(within(dialog).getByRole("radiogroup", { name: "Варианты ответа" })).toBeInTheDocument()
    expect(within(dialog).getByText("Рекомендация")).toBeInTheDocument()
    expect(within(dialog).getByText("Обратимо")).toBeInTheDocument()

    await userEventApi.click(within(dialog).getByRole("radio", { name: "SQLite" }))
    await userEventApi.type(within(dialog).getByLabelText("Комментарий"), "нужен Postgres")
    await userEventApi.click(within(dialog).getByRole("button", { name: "Ответить" }))

    expect(await screen.findByText("Ответ отправлен")).toBeInTheDocument()
    expect(screen.queryByRole("dialog")).toBeNull()
    expect(body).toEqual({
      escalationId: escalation.id,
      optionId: "sqlite",
      note: "нужен Postgres",
    })
  })

  it("keeps the sheet open with the selection when the answer fails", async () => {
    await i18n.changeLanguage("ru")
    installApiMock({
      ...intentRoutes(),
      [`POST /api/intents/${intentId}/answer`]: () =>
        jsonResponse({ code: "INTERNAL", message: "boom" }, 500),
    })
    const userEventApi = userEvent.setup()
    renderApp(`/intents/${intentId}`)

    await screen.findByText("Какую базу использовать?")
    const card = document.querySelector(".p-escalation") as HTMLElement
    await userEventApi.click(await within(card).findByRole("button", { name: "Ответить" }))

    const dialog = await screen.findByRole("dialog", { name: "Какую базу использовать?" })
    const sqlite = within(dialog).getByRole("radio", { name: "SQLite" })
    await userEventApi.click(sqlite)
    await userEventApi.click(within(dialog).getByRole("button", { name: "Ответить" }))

    expect(await within(dialog).findByRole("alert")).toBeInTheDocument()
    expect(sqlite).toBeChecked()
    expect(screen.queryByText("Ответ отправлен")).toBeNull()
    expect(screen.getByRole("dialog", { name: "Какую базу использовать?" })).toBeInTheDocument()
  })

  it("renders read-only text for a viewer instead of the composer and answer buttons", async () => {
    await i18n.changeLanguage("ru")
    const fetchMock = installApiMock(intentRoutes("clarifying", "viewer"))
    renderApp(`/intents/${intentId}`)

    await screen.findByRole("heading", { name: "Хранить интенты", level: 1 })
    expect(await screen.findByText("Наблюдатель не может отвечать")).toBeInTheDocument()
    expect(await screen.findByText("Ваша роль — только чтение.")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Ответить" })).toBeNull()
    expect(screen.queryByLabelText("Сообщение")).toBeNull()
    expect(screen.queryByRole("button", { name: "Принять" })).toBeNull()

    const mutations = fetchMock.mock.calls.filter(({ 0: input }) => {
      const url = new URL(input.url, "http://localhost")
      return input.method !== "GET" && url.pathname === `/api/intents/${intentId}/answer`
    })
    expect(mutations).toHaveLength(0)
    expect(
      fetchMock.mock.calls.filter(({ 0: input }) => {
        const url = new URL(input.url, "http://localhost")
        return input.method !== "GET" && url.pathname === `/api/intents/${intentId}/messages`
      }),
    ).toHaveLength(0)
  })

  it("shows the truthful acceptance card and accepts only as the owner", async () => {
    await i18n.changeLanguage("ru")
    const accept = delayedResponse<Response>()
    installApiMock({
      ...intentRoutes("awaiting_acceptance"),
      [`POST /api/intents/${intentId}/accept`]: () => accept.promise,
    })
    const userEventApi = userEvent.setup()
    renderApp(`/intents/${intentId}`)

    expect(await screen.findByText("1 из 2")).toBeInTheDocument()
    const card = document.querySelector(".p-acceptance") as HTMLElement
    expect(within(card).getByText("Пройден")).toBeInTheDocument()
    expect(within(card).getByText("Ожидает")).toBeInTheDocument()
    expect(
      within(card).getByText(
        "Если принять, фронт-офис будет опираться на эти факты без повторных вопросов.",
      ),
    ).toBeInTheDocument()

    const acceptButton = within(card).getByRole("button", { name: "Принять" })
    await userEventApi.click(acceptButton)
    expect(acceptButton).toHaveAttribute("aria-busy", "true")

    accept.resolve(jsonResponse({ ...intentDetail.intent, status: "accepted" }))
    expect(await within(card).findByText("Принят")).toBeInTheDocument()
  })

  it.each(["editor", "viewer"] as const)(
    "keeps the accept control from the %s while the intent awaits acceptance",
    async (role) => {
      await i18n.changeLanguage("ru")
      const fetchMock = installApiMock(intentRoutes("awaiting_acceptance", role))
      renderApp(`/intents/${intentId}`)

      expect(await screen.findByText("1 из 2")).toBeInTheDocument()
      const card = document.querySelector(".p-acceptance") as HTMLElement
      expect(
        within(card).getByText("Принять может только владелец проекта."),
      ).toBeInTheDocument()
      expect(within(card).queryByRole("button", { name: "Принять" })).toBeNull()
      expect(
        fetchMock.mock.calls.filter(([input]) => {
          const url = new URL(input.url, "http://localhost")
          return input.method !== "GET" && url.pathname === `/api/intents/${intentId}/accept`
        }),
      ).toHaveLength(0)
    },
  )

  it("renders each block independently when one read model fails", async () => {
    await i18n.changeLanguage("ru")
    let resolveSpec: (response: Response) => void = () => undefined
    installApiMock({
      ...intentRoutes(),
      [`GET /api/intents/${intentId}/evidence`]: () =>
        jsonResponse({ code: "INTERNAL", message: "boom" }, 500),
      [`GET /api/intents/${intentId}/spec`]: () =>
        new Promise<Response>((resolve) => {
          resolveSpec = resolve
        }),
    })
    renderApp(`/intents/${intentId}`)

    expect(
      await screen.findByRole("heading", { name: "Хранить интенты", level: 1 }),
    ).toBeInTheDocument()
    expect(screen.getAllByRole("status").length).toBeGreaterThan(0)

    await waitFor(() => {
      const files = document.querySelector("#intent-files-title")?.closest("section")
      expect(files).not.toBeNull()
      expect(within(files as HTMLElement).getByRole("alert")).toBeInTheDocument()
      expect(within(files as HTMLElement).getByRole("button", { name: "Повторить" })).toBeInTheDocument()
    })
    expect(screen.getByRole("heading", { name: "Хранить интенты", level: 1 })).toBeInTheDocument()

    resolveSpec(jsonResponse(specBundle))
    expect(await screen.findByText("Утверждена")).toBeInTheDocument()
  })

  it("shows one sticky action and the back row on the intent surface", async () => {
    await i18n.changeLanguage("ru")
    installApiMock(intentRoutes())
    renderApp(`/intents/${intentId}`)

    await screen.findByRole("heading", { name: "Хранить интенты", level: 1 })
    const sticky = document.querySelector(".p-intent-sticky")
    expect(sticky).not.toBeNull()
    const stickyElement = sticky as HTMLElement
    expect(
      await within(stickyElement).findByRole("button", { name: "Ответить" }),
    ).toBeInTheDocument()
    expect(within(stickyElement).getAllByRole("button")).toHaveLength(1)
    expect(within(stickyElement).getByRole("link", { name: "Назад" })).toHaveAttribute(
      "href",
      "/intents?project=alpha",
    )
    expect(
      screen.getAllByRole("navigation", { name: "Основная навигация" }).length,
    ).toBeGreaterThan(0)
  })
})
