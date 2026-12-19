import { cleanup, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"
import type { WorkView } from "@intentra/contracts"
import { i18n } from "../i18n"
import { installApiMock, jsonResponse, requestJson } from "../test/apiMock"
import { intentDetail, meContext, user, workView } from "../test/fixtures"
import { renderApp } from "../test/render"

const createdIntentId = "00000000-0000-4000-8000-000000000101"
const questionIntentId = "00000000-0000-4000-8000-000000000101"
const acceptanceIntentId = "00000000-0000-4000-8000-000000000105"
const failedIntentId = "00000000-0000-4000-8000-000000000104"
const offlineRunnerId = "00000000-0000-4000-8000-000000000301"
const firstQuestionId = "00000000-0000-4000-8000-000000000201"

const routes = (work: WorkView = workView) => ({
  "GET /api/auth/me": () => jsonResponse(user),
  "GET /api/me/context": () => jsonResponse(meContext),
  "GET /api/workspaces/platform/work": () => jsonResponse(work),
  "GET /api/notifications": () =>
    jsonResponse({ items: [], nextCursor: null, unreadCount: 0 }),
  "GET /api/notifications/unread-count": () => jsonResponse({ count: 0 }),
  [`PATCH /api/intents/${questionIntentId}`]: () =>
    jsonResponse({ ...intentDetail.intent, priority: "urgent" }),
  "POST /api/workspaces/platform/intents": () =>
    jsonResponse({ ...intentDetail.intent, id: createdIntentId }, 201),
})

const requestsTo = (
  fetchMock: ReturnType<typeof installApiMock>,
  method: string,
  path: string,
) =>
  fetchMock.mock.calls.filter(([request]) => {
    const url = new URL(request.url, "http://localhost")
    return request.method.toUpperCase() === method && url.pathname === path
  })

const selectScope = async (userEventInstance: ReturnType<typeof userEvent.setup>) => {
  await userEventInstance.click(screen.getByRole("button", { name: /Ассистент определит/ }))
  await userEventInstance.click(await screen.findByRole("option", { name: "alpha" }))
}

const stubDesktop = (matches: boolean) =>
  vi.spyOn(window, "matchMedia").mockImplementation(
    (query: string) =>
      ({
        matches: query === "(min-width: 1200px)" && matches,
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      }) as unknown as MediaQueryList,
  )

afterEach(() => {
  vi.restoreAllMocks()
})

const composerRegion = (): HTMLElement => {
  const element = document.querySelector(".p-work-composer")
  if (!(element instanceof HTMLElement)) throw new Error("expected the composer")
  return element
}

const selectHighPriority = async (userEventInstance: ReturnType<typeof userEvent.setup>) => {
  await userEventInstance.click(within(composerRegion()).getByRole("button", { name: /^Приоритет:/ }))
  await userEventInstance.click(await screen.findByRole("menuitemradio", { name: /Высокий/ }))
}

describe("WorkHomePage", () => {
  it("creates an intent from the composer and opens it", async () => {
    await i18n.changeLanguage("ru")
    const fetchMock = installApiMock(routes())
    const userEventInstance = userEvent.setup()
    const view = renderApp("/work")

    expect(await screen.findByRole("heading", { name: "Работа", level: 1 })).toBeInTheDocument()
    expect(await screen.findByText("Пространство: Платформа · 4 проекта")).toBeInTheDocument()
    expect(screen.getByText("2 ответа ждут · 1 исполнитель свободен")).toBeInTheDocument()
    expect(
      screen.getByText("Пространство «Платформа» · задачи распределятся по проектам"),
    ).toBeInTheDocument()

    await userEventInstance.type(
      await screen.findByLabelText("Что нужно сделать?"),
      "Add a queue strip to Work. Then more.",
    )
    await selectScope(userEventInstance)
    await selectHighPriority(userEventInstance)
    await userEventInstance.click(screen.getByRole("button", { name: "Создать" }))

    await waitFor(() => {
      expect(view.router.state.location.pathname).toBe(`/intents/${createdIntentId}`)
    })
    const posts = requestsTo(fetchMock, "POST", "/api/workspaces/platform/intents")
    expect(posts).toHaveLength(1)
    const request = posts[0]?.[0]
    if (request === undefined) throw new Error("expected a create request")
    expect(await requestJson<unknown>(request)).toEqual({
      title: "Add a queue strip to Work",
      statement: "Add a queue strip to Work. Then more.",
      priority: "high",
      projectKeys: ["alpha"],
    })
  })

  it("opens the exact question, panel, task and runner targets", async () => {
    await i18n.changeLanguage("ru")
    installApiMock(routes())
    const view = renderApp("/work")

    expect(await screen.findByRole("heading", { name: "Работа", level: 1 })).toBeInTheDocument()
    await screen.findAllByText("Alpha question")

    const hrefs = [
      `/intents/${questionIntentId}?q=${firstQuestionId}`,
      `/intents/${acceptanceIntentId}?panel=acceptance`,
      `/intents/${failedIntentId}?panel=execution&task=task-1`,
      `/runners?runner=${offlineRunnerId}`,
      "/projects/gamma/runners",
    ]
    await waitFor(() => {
      for (const href of hrefs) {
        expect(
          document.querySelector(`a[href="${href}"]`),
          `${href} must be rendered`,
        ).not.toBeNull()
      }
    })
    view.unmount()
    cleanup()

    const withoutTask: WorkView = {
      ...workView,
      attention: workView.attention.map((card) =>
        card.kind === "gate_failed" ? { ...card, taskId: null } : card,
      ),
    }
    installApiMock(routes(withoutTask))
    renderApp("/work")
    expect(await screen.findByRole("heading", { name: "Работа", level: 1 })).toBeInTheDocument()
    await waitFor(() => {
      expect(
        document.querySelector(`a[href="/intents/${failedIntentId}?panel=execution"]`),
      ).not.toBeNull()
    })
    expect(
      document.querySelector(`a[href="/intents/${failedIntentId}?panel=execution&task=task-1"]`),
    ).toBeNull()
  })

  it("scopes the list and the request to the project filter", async () => {
    await i18n.changeLanguage("ru")
    const projectIntent = (title: string) =>
      workView.intents.items.find((intent) => intent.title === title)
    const acceptance = projectIntent("Alpha and api acceptance")
    const accepted = projectIntent("Api accepted")
    const queued = projectIntent("Api queued")
    if (acceptance === undefined || accepted === undefined || queued === undefined) {
      throw new Error("expected the api project intents in the fixture")
    }
    const filtered: WorkView = {
      ...workView,
      segments: { all: 3, mine: 1, active: 1, queued: 1, done: 1 },
      intents: { items: [acceptance, accepted, queued], nextCursor: null },
    }
    const contextWithApi = {
      ...meContext,
      projects: workView.projects.map((entry) => ({
        ...entry,
        role: "owner" as const,
        counts: { intents: 0, openIntents: 0, members: 1, runners: 0, openEscalations: 0 },
      })),
    }
    const fetchMock = installApiMock({
      ...routes(),
      "GET /api/me/context": () => jsonResponse(contextWithApi),
      "GET /api/workspaces/platform/work": (request) => {
        const url = new URL(request.url, "http://localhost")
        return jsonResponse(url.searchParams.get("project") === "api" ? filtered : workView)
      },
    })
    const userEventInstance = userEvent.setup()
    renderApp("/work")

    expect(await screen.findByRole("heading", { name: "Работа", level: 1 })).toBeInTheDocument()
    const projectGroup = await screen.findByRole("group", { name: "Проекты" })
    await userEventInstance.click(
      within(projectGroup).getByRole("button", {
        name: "api",
      }),
    )

    await waitFor(() => {
      const scoped = fetchMock.mock.calls.filter(([request]) => {
        const url = new URL(request.url, "http://localhost")
        return (
          url.pathname === "/api/workspaces/platform/work" &&
          url.searchParams.get("project") === "api"
        )
      })
      expect(scoped).toHaveLength(1)
    })
    await waitFor(() => {
      const rows = [...document.querySelectorAll(".p-work-row__title")].map(
        (row) => row.textContent,
      )
      expect(rows).toEqual(["Alpha and api acceptance", "Api accepted", "Api queued"])
    })
  })

  it("updates the priority from a row glyph and from the composer chip", async () => {
    await i18n.changeLanguage("ru")
    const fetchMock = installApiMock(routes())
    const userEventInstance = userEvent.setup()
    renderApp("/work")

    expect(await screen.findByRole("heading", { name: "Работа", level: 1 })).toBeInTheDocument()
    const glyph = await screen.findByRole("button", { name: "Изменить приоритет: Высокий" })
    await userEventInstance.click(glyph)
    await userEventInstance.click(
      await screen.findByRole("menuitemradio", { name: /Срочный/ }),
    )

    await waitFor(() => {
      expect(requestsTo(fetchMock, "PATCH", `/api/intents/${questionIntentId}`)).toHaveLength(1)
    })
    const patch = requestsTo(fetchMock, "PATCH", `/api/intents/${questionIntentId}`)[0]?.[0]
    if (patch === undefined) throw new Error("expected a priority request")
    expect(await requestJson<unknown>(patch)).toEqual({ priority: "urgent" })

    await userEventInstance.type(
      screen.getByLabelText("Что нужно сделать?"),
      "Composer priority",
    )
    await userEventInstance.click(
      within(composerRegion()).getByRole("button", { name: "Приоритет: Обычный" }),
    )
    await userEventInstance.click(
      await screen.findByRole("menuitemradio", { name: /Высокий/ }),
    )
    await userEventInstance.click(screen.getByRole("button", { name: "Создать" }))

    await waitFor(() => {
      expect(requestsTo(fetchMock, "POST", "/api/workspaces/platform/intents")).toHaveLength(1)
    })
    const createRequest = requestsTo(
      fetchMock,
      "POST",
      "/api/workspaces/platform/intents",
    )[0]?.[0]
    if (createRequest === undefined) throw new Error("expected a create request")
    expect(await requestJson<Record<string, unknown>>(createRequest)).toMatchObject({
      priority: "high",
    })
  })

  it("focuses the composer for the create hash and clears the hash", async () => {
    await i18n.changeLanguage("ru")
    installApiMock(routes())
    const view = renderApp("/work#create")

    expect(await screen.findByRole("heading", { name: "Работа", level: 1 })).toBeInTheDocument()
    await waitFor(() => {
      expect(document.activeElement?.id).toBe("work-composer-statement")
    })
    await waitFor(() => {
      expect(view.router.state.location.hash).toBe("")
    })
  })

  it("shows one skeleton while pending and the error alone when the first read fails", async () => {
    await i18n.changeLanguage("ru")
    let resolveWork: (response: Response) => void = () => undefined
    const pending = new Promise<Response>((resolve) => {
      resolveWork = resolve
    })
    installApiMock({
      ...routes(),
      "GET /api/workspaces/platform/work": () => pending,
    })
    const view = renderApp("/work")

    expect(await screen.findByRole("heading", { name: "Работа", level: 1 })).toBeInTheDocument()
    await waitFor(() => {
      expect(document.querySelectorAll(".p-skeleton-group")).toHaveLength(1)
    })
    view.unmount()
    cleanup()
    resolveWork(jsonResponse(workView))

    installApiMock({
      ...routes(),
      "GET /api/workspaces/platform/work": () =>
        jsonResponse({ code: "INTERNAL", message: "boom" }, 500),
    })
    renderApp("/work")

    expect(await screen.findByRole("heading", { name: "Работа", level: 1 })).toBeInTheDocument()
    expect(await screen.findByText("Пространство: Платформа · 2 проекта")).toBeInTheDocument()
    expect(document.querySelector(".p-work__actions button")).toHaveTextContent("Новый интент")
    expect(await screen.findByRole("button", { name: "Повторить" })).toBeInTheDocument()
    expect(document.querySelectorAll(".p-skeleton-group")).toHaveLength(0)
    const userEventInstance = userEvent.setup()
    await userEventInstance.click(
      await screen.findByRole("button", { name: /Ассистент определит/ }),
    )
    expect(await screen.findByRole("option", { name: "Все проекты (2)" })).toBeInTheDocument()
  })

  it("orders attention before the list below 1200 and keeps queue and health after it", async () => {
    await i18n.changeLanguage("ru")
    installApiMock(routes())
    renderApp("/work")

    expect(await screen.findByRole("heading", { name: "Работа", level: 1 })).toBeInTheDocument()
    await screen.findAllByText("Alpha question")
    expect(document.querySelector(".p-work__rail")).toBeNull()
    const grid = document.querySelector(".p-work__grid") as HTMLElement
    const children = [...grid.children]
    expect(children[0]?.classList.contains("p-work__attention-section")).toBe(true)
    expect(children[1]?.classList.contains("p-work__main")).toBe(true)
    expect(children[2]?.classList.contains("p-work-queue")).toBe(true)
    expect(children[3]?.classList.contains("p-work-health")).toBe(true)
    const heading = document.getElementById("work-attention-title")
    const list = document.querySelector(".p-work__rows")
    if (heading === null || list === null) throw new Error("expected the attention heading and the list")
    expect(heading.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0)
    expect(children[1]?.compareDocumentPosition(children[2] as Node)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    )
  })

  it("keeps the queue and health in the rail and derives row state from attention", async () => {
    await i18n.changeLanguage("ru")
    stubDesktop(true)
    installApiMock(routes())
    const user = userEvent.setup()
    renderApp("/work")

    expect(await screen.findByRole("heading", { name: "Работа", level: 1 })).toBeInTheDocument()
    await screen.findAllByText("Alpha question")

    const rail = document.querySelector(".p-work__rail") as HTMLElement
    expect(rail.querySelector(".p-work-queue")).not.toBeNull()
    expect(rail.querySelector(".p-work-health")).not.toBeNull()
    expect(document.querySelectorAll("#work-health-title")).toHaveLength(1)
    expect(rail.querySelector(".p-work__rail-head .p-count-badge")).toHaveTextContent("6")
    expect(document.querySelector(".p-work-attention__workspace")).toHaveTextContent("Платформа")

    const summary = document.querySelector(".p-work-attention-summary") as HTMLElement
    expect(summary).not.toBeNull()
    expect(within(summary).getByText("2 вопроса ждут ответа")).toBeInTheDocument()
    expect(within(summary).getByRole("link", { name: "Ответить" })).toHaveAttribute(
      "href",
      `/intents/${questionIntentId}?q=${firstQuestionId}`,
    )
    await user.click(within(summary).getByRole("button", { name: "Показать все" }))
    expect(rail).toHaveAttribute("data-attention-expanded", "true")

    const contextMark = document.querySelector(".p-work__context-mark")
    expect(contextMark).toHaveTextContent("ПЛ")
    expect(contextMark).toHaveAttribute("aria-hidden", "true")

    const rows = [...document.querySelectorAll(".p-work-row")]
    const rowState = (title: string) =>
      rows
        .find((row) => row.querySelector(".p-work-row__title")?.textContent === title)
        ?.querySelector(".p-work-row__state-word")?.textContent
    const rowStage = (title: string) =>
      rows
        .find((row) => row.querySelector(".p-work-row__title")?.textContent === title)
        ?.querySelector(".p-work-row__stage")?.textContent

    expect(rowState("Alpha question")).toBe("Ждёт ответа")
    expect(rowState("Beta failed")).toBe("Сбой")
    expect(rowState("Alpha and api acceptance")).toBe("Ждёт приёмки")
    expect(rowState("Gamma work")).toBe("В очереди")
    expect(rowStage("Alpha question")).toBe("Исполнение")
  })

  it("shows the paused state word on a paused row without a second label", async () => {
    await i18n.changeLanguage("ru")
    const pausedWork: WorkView = {
      ...workView,
      intents: {
        ...workView.intents,
        items: workView.intents.items.map((intent) =>
          intent.title === "Gamma work"
            ? { ...intent, pausedAt: "2026-01-01T06:30:00.000Z" }
            : intent,
        ),
      },
    }
    installApiMock(routes(pausedWork))
    renderApp("/work")

    expect(await screen.findByRole("heading", { name: "Работа", level: 1 })).toBeInTheDocument()
    await screen.findAllByText("Gamma work")
    const rows = [...document.querySelectorAll(".p-work-row")]
    const row = rows.find(
      (entry) => entry.querySelector(".p-work-row__title")?.textContent === "Gamma work",
    )
    expect(row?.querySelector(".p-work-row__state-word")?.textContent).toBe("На паузе")
    expect(row?.querySelector(".p-work-row__paused")).toBeNull()
  })

  it("focuses the Work search on slash instead of opening the palette", async () => {
    await i18n.changeLanguage("ru")
    installApiMock(routes())
    const user = userEvent.setup()
    renderApp("/work")

    const search = await screen.findByLabelText("Поиск по работе")
    expect(search).toHaveAttribute("data-surface-search")
    await user.keyboard("/")
    expect(search).toHaveFocus()
    expect(screen.queryByRole("dialog")).toBeNull()
  })

  it("offers the empty state action to a workspace owner", async () => {
    await i18n.changeLanguage("ru")
    const emptyWork: WorkView = {
      ...workView,
      attention: [],
      intents: { items: [], nextCursor: null },
      segments: { all: 0, mine: 0, active: 0, queued: 0, done: 0 },
    }
    installApiMock(routes(emptyWork))
    const user = userEvent.setup()
    renderApp("/work")

    expect(await screen.findByText("Пока тихо")).toBeInTheDocument()
    expect(
      screen.getByText("Сформулируйте первый интент — это одна фраза."),
    ).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "Сформулировать интент" }))
    expect(document.activeElement?.id).toBe("work-composer-statement")
  })

  it("renders the viewer glyph without a menu and sends no write", async () => {
    await i18n.changeLanguage("ru")
    const viewerContext = {
      ...meContext,
      workspaces: meContext.workspaces.map((workspace) =>
        workspace.key === "platform" ? { ...workspace, role: "viewer" as const } : workspace,
      ),
      activeWorkspace: { ...meContext.activeWorkspace, role: "viewer" as const },
    }
    const viewerWork: WorkView = {
      ...workView,
      workspace: { ...workView.workspace, role: "viewer" },
    }
    const fetchMock = installApiMock({
      ...routes(viewerWork),
      "GET /api/me/context": () => jsonResponse(viewerContext),
    })
    renderApp("/work")

    expect(await screen.findByRole("heading", { name: "Работа", level: 1 })).toBeInTheDocument()
    expect(await screen.findByLabelText("Приоритет: Высокий")).toBeInTheDocument()
    expect(screen.queryByRole("menuitemradio")).toBeNull()
    const statement = screen.getByLabelText("Что нужно сделать?")
    expect(statement).toBeDisabled()
    expect(screen.getByRole("button", { name: "Создать" })).toBeDisabled()
    expect(screen.getByText("Вы наблюдатель: создание недоступно.")).toBeInTheDocument()
    expect(
      fetchMock.mock.calls.filter(([request]) => request.method.toUpperCase() === "PATCH"),
    ).toHaveLength(0)
  })
})
