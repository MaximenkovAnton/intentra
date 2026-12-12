import { act, configure, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { beforeEach, describe, expect, it } from "vitest"
import { i18n } from "../i18n"
import { installApiMock, jsonResponse } from "../test/apiMock"
import type { RouteHandler } from "../test/apiMock"
import {
  alphaContextProject,
  awaitingIntentSummary,
  emptyEvidence,
  intentId,
  intentSummary,
  meContext,
  runnerSummary,
  today,
  todayEscalation,
} from "../test/fixtures"
import { renderApp } from "../test/render"

configure({ asyncUtilTimeout: 5_000 })

type ApiMock = ReturnType<typeof installApiMock>

const acceptedIntent = (id: string, title: string, acceptedAt: string) =>
  ({
    ...intentSummary,
    id,
    title,
    status: "accepted" as const,
    stage: null,
    acceptedAt,
  })

const acceptedList = [
  acceptedIntent("00000000-0000-4000-8000-000000000104", "Результат D", "2026-01-01T10:00:00.000Z"),
  acceptedIntent("00000000-0000-4000-8000-000000000103", "Результат C", "2026-01-02T10:00:00.000Z"),
  acceptedIntent("00000000-0000-4000-8000-000000000102", "Результат B", "2026-01-03T10:00:00.000Z"),
  acceptedIntent("00000000-0000-4000-8000-000000000101", "Результат A", "2026-01-04T10:00:00.000Z"),
]

const workIntent = (id: string, title: string, status: "building" | "verifying") =>
  ({ ...intentSummary, id, title, status })

const quietToday = {
  ...today,
  requiresYou: { escalations: [], awaitingAcceptance: [] },
  inMotion: [],
  runners: [],
}

const baseRoutes = (): Record<string, RouteHandler> => ({
  "GET /api/auth/me": () => jsonResponse(meContext.user),
  "GET /api/me/context": () => jsonResponse(meContext),
  "GET /api/today": () => jsonResponse(today),
  "GET /api/intents": () => jsonResponse({ items: acceptedList, nextCursor: null }),
  "GET /api/notifications": () => jsonResponse({ items: [], nextCursor: null, unreadCount: 0 }),
  "GET /api/notifications/unread-count": () => jsonResponse({ count: 0 }),
})

const install = (routes: Record<string, RouteHandler> = {}): ApiMock =>
  installApiMock({ ...baseRoutes(), ...routes })

const calls = (mock: ApiMock, method: string, path: string): Request[] =>
  mock.mock.calls
    .map(([request]) => request)
    .filter(
      (request) =>
        request.method === method && new URL(request.url, "http://localhost").pathname === path,
    )

describe("OverviewPage", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("ru")
  })

  it("renders the overview header from the URL project", async () => {
    const mock = install({
      "GET /api/me/context": () =>
        jsonResponse({ ...meContext, activeProject: { key: "beta", name: "Beta", role: "owner" } }),
    })

    renderApp("/overview?project=alpha")

    expect(await screen.findByRole("heading", { level: 1, name: "Обзор" })).toBeInTheDocument()
    expect(screen.getByText("Пульс системы")).toBeInTheDocument()
    expect(screen.getByText("Спокойная картина текущей работы Intentra")).toBeInTheDocument()
    expect(await screen.findByText("Проект: Alpha")).toBeInTheDocument()
    expect(await screen.findByRole("link", { name: "Все намерения" })).toHaveAttribute(
      "href",
      "/intents",
    )
    const request = calls(mock, "GET", "/api/today")[0]
    expect(request === undefined ? null : new URL(request.url).searchParams.get("project")).toBe(
      "alpha",
    )
  })

  it("shows only human decisions in the attention zone", async () => {
    const awaiting = {
      ...awaitingIntentSummary,
      title: "Принять UI",
      project: { id: "00000000-0000-4000-8000-000000000011", key: "alpha", name: "Alpha" },
    }
    install({
      "GET /api/today": () =>
        jsonResponse({
          ...today,
          requiresYou: { escalations: [todayEscalation], awaitingAcceptance: [awaiting] },
        }),
    })

    renderApp("/overview")

    const attention = await screen.findByRole("region", { name: "Требует внимания" })
    expect(within(attention).getByRole("heading", { level: 2, name: "Требует внимания" })).toBeInTheDocument()
    expect(within(attention).getByText("2")).toBeInTheDocument()
    expect(within(attention).getAllByRole("article")).toHaveLength(2)
    expect(within(attention).queryByText("build-box")).toBeNull()
  })

  it("links an awaiting acceptance to the acceptance tab without an accept action", async () => {
    install({
      "GET /api/today": () =>
        jsonResponse({
          ...today,
          requiresYou: { escalations: [], awaitingAcceptance: [awaitingIntentSummary] },
        }),
    })

    renderApp("/overview")

    const attention = await screen.findByRole("region", { name: "Требует внимания" })
    const card = within(attention).getAllByRole("article")[0]
    if (card === undefined) throw new Error("expected an attention card")
    expect(within(card).getByRole("link", { name: "Проверить результат" })).toHaveAttribute(
      "href",
      `/intents/${intentId}/acceptance`,
    )
    expect(within(card).getByRole("link", { name: "Открыть намерение" })).toHaveAttribute(
      "href",
      `/intents/${intentId}`,
    )
    expect(within(card).queryByRole("button", { name: "Принять" })).toBeNull()
  })

  it("renders a workspace intent without an anchor project", async () => {
    const scoped = {
      ...awaitingIntentSummary,
      id: "i-scoped",
      title: "Собрать релиз",
      project: null,
      projects: [
        { key: "core", name: "Core" },
        { key: "api", name: "API" },
      ],
    }
    const emptyScope = {
      ...awaitingIntentSummary,
      id: "i-empty-scope",
      title: "Разобраться без проекта",
      project: null,
      projects: [],
    }
    install({
      "GET /api/today": () =>
        jsonResponse({
          ...quietToday,
          requiresYou: { escalations: [], awaitingAcceptance: [scoped, emptyScope] },
        }),
    })

    renderApp("/overview")

    const attention = await screen.findByRole("region", { name: "Требует внимания" })
    expect(
      within(attention).getByRole("heading", { level: 3, name: "Собрать релиз" }),
    ).toBeInTheDocument()
    expect(within(attention).getByText(/core, api/)).toBeInTheDocument()
    expect(
      within(attention).getByRole("heading", { level: 3, name: "Разобраться без проекта" }),
    ).toBeInTheDocument()
    expect(within(attention).getByText(/Без проектов/)).toBeInTheDocument()
  })

  it("keeps only building and verifying in the work zone", async () => {
    install({
      "GET /api/today": () =>
        jsonResponse({
          ...quietToday,
          inMotion: [
            workIntent("i-building", "Собирать UI", "building"),
            workIntent("i-verifying", "Проверять UI", "verifying"),
            { ...intentSummary, id: "i-planned", title: "Планировать UI", status: "planned" },
            {
              ...intentSummary,
              id: "i-accepting",
              title: "Принимать UI",
              status: "awaiting_acceptance",
            },
          ],
        }),
    })

    renderApp("/overview")

    const work = await screen.findByRole("region", { name: "В работе" })
    expect(within(work).getByText("Собирать UI")).toBeInTheDocument()
    expect(within(work).getByText("Проверять UI")).toBeInTheDocument()
    expect(within(work).queryByText("Планировать UI")).toBeNull()
    expect(within(work).queryByText("Принимать UI")).toBeNull()
  })

  it("renders compact work rows with ten dots and no metadata", async () => {
    install({
      "GET /api/today": () =>
        jsonResponse({
          ...quietToday,
          inMotion: [workIntent("i-building", "Собирать UI", "building")],
        }),
    })

    renderApp("/overview")

    const work = await screen.findByRole("region", { name: "В работе" })
    const row = work.querySelector(".p-intent-row")
    if (row === null) throw new Error("expected a work row")
    expect(within(row as HTMLElement).getByRole("link", { name: "Собирать UI" })).toHaveAttribute(
      "href",
      "/intents/i-building",
    )
    expect(row.querySelectorAll("[data-dot]")).toHaveLength(10)
    expect(row.querySelector("time")).toBeNull()
    expect((row.textContent ?? "").toLowerCase()).not.toContain("build")
  })

  it("counts the four runner states from the today read model", async () => {
    const runners = [
      { ...runnerSummary, id: "r-online-idle", status: "online" as const, activeJob: null },
      { ...runnerSummary, id: "r-online-busy", status: "online" as const },
      { ...runnerSummary, id: "r-offline", status: "offline" as const, activeJob: null },
      { ...runnerSummary, id: "r-revoked", status: "revoked" as const, activeJob: null },
    ]
    install({
      "GET /api/today": () => jsonResponse({ ...quietToday, runners }),
    })

    renderApp("/overview")

    const system = await screen.findByRole("region", { name: "Состояние системы" })
    for (const [label, value] of [
      ["В сети", "2"],
      ["Выполняют работу", "1"],
      ["Не в сети", "1"],
      ["Отозваны", "1"],
    ] as const) {
      const term = within(system).getByText(label)
      expect(term.parentElement?.textContent).toContain(value)
    }
    expect(
      within(system).getByText(
        "Фактическое состояние runner’ов, без аналитики и рекомендаций.",
      ),
    ).toBeInTheDocument()
    expect(within(system).getByRole("link", { name: "Runner’ы" })).toHaveAttribute(
      "href",
      "/runners",
    )
  })

  it("renders the quiet system state without runners", async () => {
    install({
      "GET /api/today": () => jsonResponse(quietToday),
    })

    renderApp("/overview")

    const system = await screen.findByRole("region", { name: "Состояние системы" })
    expect(within(system).getByText("Пока нет Runner’ов.")).toBeInTheDocument()
    expect(within(system).getByRole("link", { name: "Runner’ы" })).toHaveAttribute(
      "href",
      "/runners",
    )
  })

  it("lists the three latest accepted intents by acceptedAt", async () => {
    install()

    renderApp("/overview")

    const results = await screen.findByRole("region", { name: "Последние результаты" })
    await within(results).findByRole("link", { name: "Результат A" })
    const titles = [...results.querySelectorAll(".p-overview__result-title")].map(
      (link) => link.textContent,
    )
    expect(titles.slice(0, 3)).toEqual(["Результат A", "Результат B", "Результат C"])
    for (const acceptedAt of [
      "2026-01-04T10:00:00.000Z",
      "2026-01-03T10:00:00.000Z",
      "2026-01-02T10:00:00.000Z",
    ]) {
      expect(results.querySelector(`time[datetime="${acceptedAt}"]`)).not.toBeNull()
    }
    expect((results.textContent ?? "").match(/Завершено/g)).toHaveLength(3)
  })

  it("links the results panel to the completed group", async () => {
    install()

    renderApp("/overview")

    const results = await screen.findByRole("region", { name: "Последние результаты" })
    const link = within(results).getByRole("link", { name: "Все" })
    const href = new URL(link.getAttribute("href") ?? "", "http://localhost")
    expect(href.pathname).toBe("/intents")
    expect(href.searchParams.get("status")).toBe("done")
    expect(href.searchParams.get("project")).toBe("alpha")
  })

  it("renders the results quiet state", async () => {
    install({
      "GET /api/intents": () => jsonResponse({ items: [], nextCursor: null }),
    })

    renderApp("/overview")

    const results = await screen.findByRole("region", { name: "Последние результаты" })
    expect(
      await within(results).findByText("Пока нет завершённых намерений."),
    ).toBeInTheDocument()
    expect(within(results).getByRole("link", { name: "Все" })).toBeInTheDocument()
  })

  it("renders the attention quiet state", async () => {
    install({ "GET /api/today": () => jsonResponse(quietToday) })

    renderApp("/overview")

    const attention = await screen.findByRole("region", { name: "Требует внимания" })
    expect(
      within(attention).getByText("Сейчас ничего не требует вашего решения."),
    ).toBeInTheDocument()
    expect(within(attention).queryAllByRole("article")).toHaveLength(0)
  })

  it("renders the work quiet state", async () => {
    install({ "GET /api/today": () => jsonResponse(quietToday) })

    renderApp("/overview")

    const work = await screen.findByRole("region", { name: "В работе" })
    expect(within(work).getByText("Пока нет активных намерений.")).toBeInTheDocument()
    expect(work.querySelectorAll(".p-intent-row")).toHaveLength(0)
  })

  it("renders the no-project empty state without the results request", async () => {
    const mock = install({ "GET /api/today": () => jsonResponse({ ...today, project: null }) })

    renderApp("/overview")

    expect(await screen.findByText("Нет доступных проектов")).toBeInTheDocument()
    expect(
      screen.getByText("Создайте первый проект, чтобы увидеть обзор работы."),
    ).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Создать проект" })).toHaveAttribute(
      "href",
      "/projects",
    )
    expect(calls(mock, "GET", "/api/intents")).toHaveLength(0)
  })

  it("answers an escalation in place", async () => {
    let answerBody: unknown = null
    const batchId = "00000000-0000-4000-8000-000000000000:1796947200000000000:1"
    const batchEscalation = { ...todayEscalation, batchId, kind: "decision" as const }
    const mock = install({
      "GET /api/today": () =>
        jsonResponse({
          ...quietToday,
          requiresYou: { escalations: [batchEscalation], awaitingAcceptance: [] },
        }),
      [`POST /api/intents/${intentId}/answers`]: async (request) => {
        answerBody = await request.json()
        return jsonResponse({
          batchId,
          answers: [
            {
              escalation: { ...batchEscalation, status: "answered", answerOption: "postgres" },
              decision: { ...emptyEvidence.decisions[0], answer: "PostgreSQL" },
            },
          ],
        })
      },
    })
    const user = userEvent.setup()

    renderApp("/overview")

    const question = await screen.findByText("Какую базу использовать?")
    const card = question.closest("article")
    if (card === null) throw new Error("expected an escalation card")
    await user.click(within(card).getByRole("button", { name: "Ответить" }))
    const dialog = await screen.findByRole("dialog")
    await user.click(within(dialog).getByRole("radio", { name: "PostgreSQL" }))
    await user.click(within(dialog).getByRole("button", { name: "Ответить" }))

    expect(await screen.findByText("Ответ отправлен · сборка продолжается")).toBeInTheDocument()
    expect(answerBody).toEqual({
      batchId,
      answers: [{ escalationId: todayEscalation.id, optionId: "postgres" }],
    })
    await waitFor(() => {
      expect(calls(mock, "GET", "/api/today")).toHaveLength(2)
    })
  })

  it("renders the loading skeleton while the read model is pending", async () => {
    let resolveToday: (response: Response) => void = () => undefined
    install({
      "GET /api/today": () =>
        new Promise<Response>((resolve) => {
          resolveToday = resolve
        }),
    })

    renderApp("/overview")

    expect(await screen.findByRole("heading", { level: 1, name: "Обзор" })).toBeInTheDocument()
    expect(document.querySelector(".p-screen")?.getAttribute("aria-busy")).toBe("true")
    expect(document.querySelector(".p-skeleton")).not.toBeNull()
    await act(async () => {
      resolveToday(jsonResponse(today))
    })
  })

  it("renders the error panel and retries the read model", async () => {
    let attempts = 0
    const mock = install({
      "GET /api/today": () => {
        attempts += 1
        return attempts === 1
          ? jsonResponse({ code: "INTERNAL", message: "boom" }, 500)
          : jsonResponse(today)
      },
    })
    const user = userEvent.setup()

    renderApp("/overview")

    expect(
      await screen.findByText("Не получилось загрузить. Данные не потеряны — попробуйте ещё раз."),
    ).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "Повторить" }))
    await waitFor(() => {
      expect(calls(mock, "GET", "/api/today")).toHaveLength(2)
    })
  })

  it("keeps the cached overview when a refetch fails", async () => {
    let fail = false
    install({
      "GET /api/today": () =>
        fail ? Promise.reject(new Error("offline")) : jsonResponse(today),
    })
    const user = userEvent.setup()

    renderApp("/overview")

    expect(await screen.findByRole("heading", { name: "Требует внимания", level: 2 })).toBeInTheDocument()
    fail = true
    await user.click(screen.getByRole("button", { name: "Обновить" }))

    expect(
      await screen.findByText("Нет связи. Показаны последние загруженные данные."),
    ).toBeInTheDocument()
    expect(screen.getByRole("heading", { name: "Требует внимания", level: 2 })).toBeInTheDocument()
    expect(screen.getByRole("heading", { name: "Состояние системы", level: 2 })).toBeInTheDocument()
  })

  it("renders the results error without blanking the page", async () => {
    let attempts = 0
    const mock = install({
      "GET /api/intents": () => {
        attempts += 1
        return attempts === 1
          ? jsonResponse({ code: "INTERNAL", message: "boom" }, 500)
          : jsonResponse({ items: acceptedList, nextCursor: null })
      },
    })
    const user = userEvent.setup()

    renderApp("/overview")

    expect(await screen.findByText("Не получилось загрузить результаты.")).toBeInTheDocument()
    expect(screen.getByRole("heading", { name: "Требует внимания", level: 2 })).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "Повторить" }))
    await waitFor(() => {
      expect(calls(mock, "GET", "/api/intents")).toHaveLength(2)
    })
  })

  it("shows the viewer read-only state and hides answering", async () => {
    install({
      "GET /api/me/context": () =>
        jsonResponse({
          ...meContext,
          projects: [{ ...alphaContextProject, role: "viewer" }, meContext.projects[1]],
        }),
      "GET /api/today": () =>
        jsonResponse({
          ...today,
          requiresYou: { escalations: [todayEscalation], awaitingAcceptance: [] },
        }),
    })

    renderApp("/overview")

    expect(await screen.findByText("Только просмотр")).toBeInTheDocument()
    expect(screen.queryAllByRole("button", { name: "Ответить" })).toHaveLength(0)
  })
})
