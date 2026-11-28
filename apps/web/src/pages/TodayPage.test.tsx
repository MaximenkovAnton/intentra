import { act, configure, screen, waitFor, within } from "@testing-library/react"

import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { i18n } from "../i18n"
import { installApiMock, jsonResponse } from "../test/apiMock"
import type { RouteHandler } from "../test/apiMock"
import {
  alphaContextProject,
  awaitingIntentSummary,
  betaContextProject,
  escalationId,
  intentId,
  member,
  meContext,
  project,
  today,
  todayAwaitingAcceptance,
  todayEscalation,
} from "../test/fixtures"
import { installShellApi } from "../test/miniRouter"
import { renderApp } from "../test/render"

configure({ asyncUtilTimeout: 5_000 })

type ApiMock = ReturnType<typeof installApiMock>

type Listener = (event: MessageEvent<string>) => void

class FakeEventSource {
  static instances: FakeEventSource[] = []
  readonly url: string
  closed = false
  onopen: (() => void) | null = null
  onerror: (() => void) | null = null
  private readonly listeners = new Map<string, Listener[]>()

  constructor(url: string) {
    this.url = url
    FakeEventSource.instances.push(this)
  }

  addEventListener(type: string, listener: Listener): void {
    const current = this.listeners.get(type) ?? []
    current.push(listener)
    this.listeners.set(type, current)
  }

  close(): void {
    this.closed = true
  }

  emit(type: string, data: unknown, lastEventId = ""): void {
    for (const listener of this.listeners.get(type) ?? []) {
      listener({ data: JSON.stringify(data), lastEventId } as MessageEvent<string>)
    }
  }

  fireError(): void {
    this.onerror?.()
  }

  fireOpen(): void {
    this.onopen?.()
  }
}

const baseRoutes: Record<string, RouteHandler> = {
  "GET /api/auth/me": () => jsonResponse(meContext.user),
  "GET /api/me/context": () => jsonResponse(meContext),
  "GET /api/today": () => jsonResponse(today),
  "GET /api/projects": () => jsonResponse({ items: [project], nextCursor: null }),
}

const install = (routes: Record<string, RouteHandler> = {}): ApiMock => {
  installShellApi()
  return installApiMock({ ...baseRoutes, ...routes })
}

const calls = (mock: ApiMock, method: string, path: string): Request[] =>
  mock.mock.calls
    .map(([request]) => request)
    .filter(
      (request) =>
        request.method === method &&
        new URL(request.url, "http://localhost").pathname === path,
    )

const bothRequiresYou = {
  ...today,
  requiresYou: {
    escalations: [todayEscalation],
    awaitingAcceptance: [awaitingIntentSummary],
  },
  inMotion: [],
}

const installMedia = (matches: boolean): void => {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("(max-width: 767px)") ? matches : false,
    media: query,
    onchange: null,
    addListener: () => undefined,
    removeListener: () => undefined,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    dispatchEvent: () => false,
  }))
}

describe("TodayPage", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("ru")
    FakeEventSource.instances = []
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it("renders the Pulse sections and the greeting from one read model", async () => {
    vi.setSystemTime(new Date("2026-01-01T18:00:00Z"))
    const deferred: { resolve: (response: Response) => void } = {
      resolve: () => undefined,
    }
    const mock = install({
      "GET /api/today": () =>
        new Promise<Response>((resolve) => {
          deferred.resolve = resolve
        }),
    })

    renderApp("/today")

    expect(await screen.findByRole("heading", { level: 1, name: "Сегодня" })).toBeInTheDocument()
    expect(document.querySelectorAll(".p-skeleton").length).toBeGreaterThanOrEqual(3)
    expect(document.querySelector(".p-screen")?.getAttribute("aria-busy")).toBe("true")

    await act(async () => {
      deferred.resolve(jsonResponse(today))
    })

    expect(await screen.findByText("Добрый вечер, Ada Lovelace")).toBeInTheDocument()
    expect(screen.getByText("Ждут решения: 1 · В движении: 1")).toBeInTheDocument()
    for (const name of ["Требует вас", "В движении", "Раннеры", "Память", "За неделю"]) {
      expect(screen.getByRole("heading", { level: 2, name })).toBeInTheDocument()
    }
    expect(calls(mock, "GET", "/api/today")).toHaveLength(1)
  })

  it("takes the project from the URL over the stored profile", async () => {
    const seen: { url: URL | null } = { url: null }
    const mock = install({
      "GET /api/today": (request) => {
        seen.url = new URL(request.url)
        return jsonResponse(today)
      },
      "GET /api/projects": () =>
        jsonResponse({
          items: [
            project,
            { ...project, id: betaContextProject.id, key: "beta", name: "Beta" },
          ],
          nextCursor: null,
        }),
      "GET /api/projects/beta/members": () =>
        jsonResponse({ items: [member("editor")], nextCursor: null }),
    })

    renderApp("/today?project=beta")

    expect(await screen.findByText("Beta")).toBeInTheDocument()
    expect(await screen.findByRole("heading", { level: 1, name: "Сегодня" })).toBeInTheDocument()
    await waitFor(() => {
      expect(seen.url).not.toBeNull()
    })
    expect(seen.url?.searchParams.get("project")).toBe("beta")
    expect(calls(mock, "GET", "/api/today")).toHaveLength(1)
  })

  it("answers an escalation through the sheet", async () => {
    let answerBody: unknown = null
    const mock = install({
      [`POST /api/intents/${intentId}/answer`]: async (request) => {
        answerBody = await request.json()
        return jsonResponse({ ...todayEscalation, status: "answered", answerOption: "postgres" })
      },
    })
    const userEventApi = userEvent.setup()

    renderApp("/today")

    const question = await screen.findByText("Какую базу использовать?")
    const card = question.closest("article")
    if (card === null) throw new Error("expected an escalation card")
    await userEventApi.click(within(card).getByRole("button", { name: "Ответить" }))
    const dialog = await screen.findByRole("dialog")
    await userEventApi.click(within(dialog).getByRole("radio", { name: "PostgreSQL" }))
    await userEventApi.click(within(dialog).getByRole("button", { name: "Ответить" }))

    expect(
      await screen.findByText("Ответ отправлен · сборка продолжается"),
    ).toBeInTheDocument()
    expect(answerBody).toEqual({ escalationId, optionId: "postgres" })
    await waitFor(() => {
      expect(calls(mock, "GET", "/api/today")).toHaveLength(2)
    })
  })

  it("asks for confirmation before accepting an intent", async () => {
    let acceptCalls = 0
    const mock = install({
      "GET /api/today": () => jsonResponse(todayAwaitingAcceptance),
      [`POST /api/intents/${intentId}/accept`]: () => {
        acceptCalls += 1
        return jsonResponse({ ...awaitingIntentSummary, status: "accepted" })
      },
    })
    const userEventApi = userEvent.setup()

    renderApp("/today")

    const acceptButton = await screen.findByRole("button", { name: "Принять" })
    await userEventApi.click(acceptButton)
    const dialog = await screen.findByRole("dialog")
    expect(
      within(dialog).getByText("Работа будет принята, эпизод запишется в память проекта."),
    ).toBeInTheDocument()
    expect(acceptCalls).toBe(0)

    await userEventApi.click(within(dialog).getByRole("button", { name: "Принять" }))

    await waitFor(() => {
      expect(acceptCalls).toBe(1)
    })
    expect(calls(mock, "POST", `/api/intents/${intentId}/accept`)).toHaveLength(1)
  })

  it("renders the viewer read-only state", async () => {
    const viewerContext = {
      ...meContext,
      projects: [{ ...alphaContextProject, role: "viewer" as const }, betaContextProject],
    }
    install({
      "GET /api/me/context": () => jsonResponse(viewerContext),
      "GET /api/today": () => jsonResponse(bothRequiresYou),
    })

    renderApp("/today")

    expect(await screen.findByText("Ждут решения: 2 · В движении: 0")).toBeInTheDocument()
    expect(screen.getByText("Только просмотр")).toBeInTheDocument()
    expect(screen.queryAllByRole("button", { name: "Ответить" })).toHaveLength(0)
    expect(screen.queryAllByRole("button", { name: "Принять" })).toHaveLength(0)
  })

  it("renders the week pulse with seven days", async () => {
    install()
    const userEventApi = userEvent.setup()

    renderApp("/today")

    expect(await screen.findByText("Принято за неделю: 3")).toBeInTheDocument()
    expect(screen.getByRole("img", { name: "За неделю: принято 3" })).toBeInTheDocument()
    await userEventApi.click(screen.getByRole("button", { name: "Показать дни" }))
    const table = screen.getByRole("table", { name: "Принятые интенты по дням" })
    expect(table.querySelectorAll("tbody tr")).toHaveLength(7)
  })

  it("links the memory card without inventing items", async () => {
    install()

    renderApp("/today")

    const memory = await screen.findByRole("region", { name: "Память" })
    expect(
      within(memory).getByText("Память проекта ищется на отдельной странице."),
    ).toBeInTheDocument()
    expect(within(memory).getByRole("link", { name: "Открыть память" })).toHaveAttribute(
      "href",
      "/memory?project=alpha",
    )
    expect(within(memory).queryAllByRole("listitem")).toHaveLength(0)
  })

  it("shows the error panel and retries the read model", async () => {
    let attempts = 0
    const mock = install({
      "GET /api/today": () => {
        attempts += 1
        return attempts === 1
          ? jsonResponse({ code: "INTERNAL", message: "boom" }, 500)
          : jsonResponse(today)
      },
    })
    const userEventApi = userEvent.setup()

    renderApp("/today")

    expect(
      await screen.findByText(
        "Не получилось загрузить. Данные не потеряны — попробуйте ещё раз.",
      ),
    ).toBeInTheDocument()
    await userEventApi.click(screen.getByRole("button", { name: "Повторить" }))
    await waitFor(() => {
      expect(calls(mock, "GET", "/api/today")).toHaveLength(2)
    })
  })

  it("shows the empty state when no project is available", async () => {
    install({
      "GET /api/today": () => jsonResponse({ ...today, project: null }),
    })

    renderApp("/today")

    expect(await screen.findByText("Сегодня тихо")).toBeInTheDocument()
    expect(
      screen.getByText("Нет доступных проектов. Начните с создания проекта."),
    ).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Создать проект" })).toHaveAttribute(
      "href",
      "/projects",
    )
  })

  it("shows the offline banner and disables answering", async () => {
    install({
      "GET /api/today": () => jsonResponse(bothRequiresYou),
    })

    renderApp("/today")

    const answer = await screen.findByRole("button", { name: "Ответить" })
    const accept = screen.getByRole("button", { name: "Принять" })

    await act(async () => {
      window.dispatchEvent(new Event("offline"))
    })

    expect(document.querySelector(".p-banner")?.textContent).toBe(
      "Нет связи. Показаны последние загруженные данные.",
    )
    expect(answer).toBeDisabled()
    expect(accept).toBeDisabled()

    await act(async () => {
      window.dispatchEvent(new Event("online"))
    })

    expect(document.querySelector(".p-banner")).toBeNull()
    expect(answer).toBeEnabled()
    expect(accept).toBeEnabled()
    expect(document.getElementById("live-connectivity")?.textContent).toBe(
      "Связь восстановлена.",
    )
  })

  it("announces the SSE reconnect and reconnects", async () => {
    vi.stubGlobal("EventSource", FakeEventSource)
    install()

    renderApp("/today")

    await screen.findByText("Ждут решения: 1 · В движении: 1")
    const first = FakeEventSource.instances[0]
    if (first === undefined) throw new Error("expected a stream")

    vi.useFakeTimers()

    act(() => {
      first.emit(
        "job.updated",
        { id: "evt-1", type: "job.updated", projectId: "p-1", at: "2026-01-01T00:00:00.000Z" },
        "evt-1",
      )
    })
    act(() => {
      first.fireError()
    })

    const message = "Живые обновления приостановлены. Переподключаемся…"
    expect(document.querySelector(".p-banner")?.textContent).toBe(message)
    expect(document.getElementById("live-connectivity")?.textContent).toBe(message)
    expect(FakeEventSource.instances).toHaveLength(1)

    act(() => {
      vi.advanceTimersByTime(1000)
    })

    expect(FakeEventSource.instances).toHaveLength(2)
    expect(FakeEventSource.instances[1]?.url).toBe("/api/events?lastEventId=evt-1")

    act(() => {
      FakeEventSource.instances[1]?.fireOpen()
    })
    expect(document.getElementById("live-connectivity")?.textContent).toBe(
      "Связь восстановлена.",
    )
  })

  it("refreshes the read model from the header", async () => {
    const mock = install()
    const userEventApi = userEvent.setup()

    renderApp("/today")

    expect(await screen.findByText(/^Обновлено/)).toBeInTheDocument()
    await userEventApi.click(screen.getByRole("button", { name: "Обновить" }))

    await waitFor(() => {
      expect(calls(mock, "GET", "/api/today")).toHaveLength(2)
    })
  })

  it("renders the mobile notification link and hides the top-bar bell", async () => {
    installMedia(true)
    install({
      "GET /api/notifications/unread-count": () => jsonResponse({ count: 2 }),
      "GET /api/notifications": () =>
        jsonResponse({ items: [], nextCursor: null, unreadCount: 2 }),
    })

    const phoneView = renderApp("/today")

    const link = await screen.findByRole("link", { name: "Уведомления" })
    expect(link).toHaveAttribute("href", "/notifications")
    expect(await within(link).findByText("2")).toBeInTheDocument()
    expect(document.querySelector("header .p-topbar__bell")).toBeNull()
    phoneView.unmount()

    installMedia(false)
    install({
      "GET /api/notifications/unread-count": () => jsonResponse({ count: 2 }),
      "GET /api/notifications": () =>
        jsonResponse({ items: [], nextCursor: null, unreadCount: 2 }),
    })
    renderApp("/today")

    await waitFor(() => {
      expect(document.querySelector(".p-topbar__bell")).not.toBeNull()
    })
  })

  it("keeps the cached Today data when a refetch fails", async () => {
    let fail = false
    install({
      "GET /api/today": () =>
        fail ? Promise.reject(new Error("offline")) : jsonResponse(today),
    })
    const user = userEvent.setup()
    renderApp("/today")

    expect(await screen.findByRole("heading", { level: 1, name: "Сегодня" })).toBeInTheDocument()
    expect(await screen.findByText("Какую базу использовать?")).toBeInTheDocument()
    fail = true
    await user.click(screen.getByRole("button", { name: "Обновить" }))

    expect(
      await screen.findByText("Нет связи. Показаны последние загруженные данные."),
    ).toBeInTheDocument()
    expect(screen.getByText("Какую базу использовать?")).toBeInTheDocument()
  })
})
