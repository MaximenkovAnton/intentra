import { createMemoryHistory } from "@tanstack/react-router"
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { readModelKeys } from "../api/readModels"
import { STAGE_KINDS } from "../api/types"
import { i18n } from "../i18n"
import { installApiMock, jsonResponse } from "../test/apiMock"
import { intentDetail, intentSummary, intentSummaryList, graceUserId, member, meContext, project, today, userId } from "../test/fixtures"
import { installShellApi } from "../test/miniRouter"
import { renderApp } from "../test/render"
import { canonicalSearch, resetReveal, writeReveal } from "./intentList"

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
}

type ObserverCallback = (entries: IntersectionObserverEntry[]) => void

class FakeIntersectionObserver {
  static instances: FakeIntersectionObserver[] = []
  private readonly callback: ObserverCallback

  constructor(callback: ObserverCallback) {
    this.callback = callback
    FakeIntersectionObserver.instances.push(this)
  }

  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}

  trigger(): void {
    this.callback([{ isIntersecting: true } as IntersectionObserverEntry])
  }
}

const nativeEventSource = globalThis.EventSource
const nativeIntersectionObserver = globalThis.IntersectionObserver

const summary = (overrides: Record<string, unknown> = {}) => ({
  ...intentSummary,
  ...overrides,
})

const ownAuthor = { userId, name: "Ada Lovelace", avatarUrl: null }
const graceAuthor = { userId: graceUserId, name: "Grace Hopper", avatarUrl: null }
const alanUserId = "00000000-0000-4000-8000-000000000029"
const alanAuthor = { userId: alanUserId, name: "Alan Turing", avatarUrl: null }

const authorPair = () => [
  summary({
    id: "mine",
    title: "Моё намерение",
    status: "planned",
    createdAt: "2026-01-01T00:00:00.000Z",
    author: ownAuthor,
  }),
  summary({
    id: "other",
    title: "Чужое намерение",
    status: "planned",
    createdAt: "2026-01-01T00:01:00.000Z",
    author: graceAuthor,
  }),
]

const fourteen = (): ReturnType<typeof summary>[] =>
  Array.from({ length: 14 }, (_, index) =>
    summary({
      id: `p${String(index)}`,
      title: `Намерение ${String(index + 1)}`,
      status: "planned",
      createdAt: `2026-01-01T00:${String(index).padStart(2, "0")}:00.000Z`,
    }),
  )

const installRoutes = (
  options: {
    context?: typeof meContext | (() => Response | Promise<Response>)
    list?: (url: URL) => Response | Promise<Response>
    created?: (body: unknown) => void
  } = {},
) => {
  const context = options.context ?? meContext
  const authUser = typeof context === "function" ? meContext.user : context.user
  installShellApi()
  return installApiMock({
    "GET /api/me/context": () =>
      typeof context === "function" ? context() : jsonResponse(context),
    "GET /api/auth/me": () => jsonResponse(authUser),
    "GET /api/today": () => jsonResponse(today),
    "GET /api/projects": () => jsonResponse({ items: [project], nextCursor: null }),
    "GET /api/projects/alpha": () => jsonResponse(project),
    "GET /api/projects/alpha/members": () =>
      jsonResponse({ items: [member("owner")], nextCursor: null }),
    "GET /api/intents": (request) =>
      options.list === undefined
        ? jsonResponse(intentSummaryList)
        : options.list(new URL(request.url, "http://localhost")),
    "POST /api/projects/alpha/intents": async (request) => {
      options.created?.(await request.json())
      return jsonResponse(intentDetail.intent, 201)
    },
  })
}

const urlsFor = (fetchMock: ReturnType<typeof installApiMock>, path: string): URL[] =>
  fetchMock.mock.calls
    .map(([request]) => request)
    .filter((request) => request.method.toUpperCase() === "GET")
    .map((request) => new URL(request.url, "http://localhost"))
    .filter((url) => url.pathname === path)

const main = (): HTMLElement => screen.getByRole("main")

const rowTitles = (): string[] =>
  Array.from(document.querySelectorAll(".p-intent-row__title")).map(
    (element) => element.textContent ?? "",
  )

const withAlphaRole = (role: "owner" | "editor" | "viewer"): typeof meContext =>
  ({
    ...meContext,
    projects: meContext.projects.map((item) =>
      item.key === "alpha" ? { ...item, role } : item,
    ),
  }) as typeof meContext

const triggerSentinel = async (): Promise<void> => {
  const observer = FakeIntersectionObserver.instances.at(-1)
  if (observer === undefined) throw new Error("expected an IntersectionObserver")
  await act(async () => {
    observer.trigger()
  })
}

describe("IntentsPage", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("ru")
    FakeEventSource.instances = []
    vi.stubGlobal("EventSource", FakeEventSource)
    FakeIntersectionObserver.instances = []
    vi.stubGlobal("IntersectionObserver", FakeIntersectionObserver)
    resetReveal("")
  })

  afterEach(() => {
    vi.stubGlobal("EventSource", nativeEventSource)
    vi.stubGlobal("IntersectionObserver", nativeIntersectionObserver)
    FakeEventSource.instances = []
  })

  it("requests the list with project and stage only", async () => {
    const fetchMock = installRoutes()
    renderApp("/intents?project=alpha&stage=build")
    await screen.findByText("Хранить интенты")

    const requests = urlsFor(fetchMock, "/api/intents")
    expect(requests).toHaveLength(1)
    const url = requests[0]
    expect(url?.searchParams.get("project")).toBe("alpha")
    expect(url?.searchParams.get("stage")).toBe("build")
    expect(url?.searchParams.get("limit")).toBe("50")
    expect(url?.searchParams.has("status")).toBe(false)
    expect(url?.searchParams.has("q")).toBe(false)
  })

  it("renders the three groups in order with their filtered counts", async () => {
    let items: ReturnType<typeof summary>[] = [
      summary({ id: "a1", title: "active-one", status: "building" }),
      summary({ id: "a2", title: "active-two", status: "verifying" }),
      summary({ id: "q1", title: "queued-one", status: "planned" }),
      summary({ id: "d1", title: "done-one", status: "accepted" }),
    ]
    installRoutes({ list: () => jsonResponse({ items, nextCursor: null }) })
    const view = renderApp("/intents")
    await screen.findByText("active-one")

    expect(
      screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent),
    ).toEqual(["В работе", "В очереди", "Завершённые"])
    expect(screen.getByText("· 2")).toBeInTheDocument()
    expect(screen.getAllByText("· 1")).toHaveLength(2)
    view.unmount()

    items = Array.from({ length: 14 }, (_, index) =>
      summary({
        id: `q${String(index)}`,
        title: `Намерение ${String(index + 1)}`,
        status: "planned",
        createdAt: `2026-01-01T00:${String(index).padStart(2, "0")}:00.000Z`,
      }),
    )
    renderApp("/intents")
    await screen.findByText("Намерение 1")

    expect(screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent)).toEqual([
      "В очереди",
    ])
    const queued = screen.getByRole("heading", { name: "В очереди" }).closest(".p-intents-group")
    expect(queued?.querySelector(".p-intents-group__count")?.textContent).toBe("· 14")
    expect(document.querySelectorAll(".p-intent-row")).toHaveLength(8)

    await triggerSentinel()
    expect(document.querySelectorAll(".p-intent-row")).toHaveLength(12)
    expect(queued?.querySelector(".p-intents-group__count")?.textContent).toBe("· 14")
  })

  it("renders one row per intent with the title, ten dots and the time in state", async () => {
    installRoutes()
    renderApp("/intents")
    const link = await screen.findByRole("link", { name: "Хранить интенты" })
    expect(link).toHaveAttribute("href", `/intents/${intentSummary.id}`)

    const row = link.closest(".p-intent-row")
    if (row === null) throw new Error("expected an intent row")
    expect(row.querySelectorAll(".p-dot")).toHaveLength(10)
    expect(within(row as HTMLElement).getByText("02:00")).toHaveAttribute(
      "title",
      "В текущем состоянии",
    )
    expect(within(row as HTMLElement).queryByText("Alpha")).toBeNull()
    expect(within(row as HTMLElement).queryByText("Исполнение")).toBeNull()
  })

  it("names the dots and exposes the ten-phase legend", async () => {
    const user = userEvent.setup()
    installRoutes()
    renderApp("/intents")
    await screen.findByRole("img", { name: "Прогресс 4 из 10, есть работа в процессе" })

    await user.click(screen.getByRole("button", { name: "Легенда точек" }))
    expect(
      await screen.findByText(
        "1 — уточнение · 2 — спецификация · 3 — план · 4–7 — задачи · 8 — проверка с DoD · 9 — тесты · 10 — готово",
      ),
    ).toBeInTheDocument()
  })

  it("writes the search and the state filter to the URL and restores them on load", async () => {
    const user = userEvent.setup()
    const fetchMock = installRoutes({
      list: () =>
        jsonResponse({
          items: [
            summary({ id: "i1", title: "Хранить интенты" }),
            summary({ id: "i2", title: "Настроить runner" }),
          ],
          nextCursor: null,
        }),
    })
    const view = renderApp("/intents")
    await screen.findByText("Хранить интенты")

    await user.type(screen.getByLabelText("Поиск по намерениям"), "хранить")
    await waitFor(() => {
      expect((view.router.state.location.search as { q?: string }).q).toBe("хранить")
    })
    expect(rowTitles()).toEqual(["Хранить интенты"])
    expect(urlsFor(fetchMock, "/api/intents").length).toBeGreaterThan(0)

    view.unmount()
    renderApp("/intents?q=хранить")
    expect(await screen.findByLabelText("Поиск по намерениям")).toHaveValue("хранить")
    await screen.findByRole("link", { name: "Хранить интенты" })
    expect(rowTitles()).toEqual(["Хранить интенты"])
  })

  it("writes the search only after the 180 ms debounce and replaces the history entry", async () => {
    installRoutes({
      list: () =>
        jsonResponse({
          items: [summary({ id: "i1", title: "Хранить интенты" })],
          nextCursor: null,
        }),
    })
    const history = createMemoryHistory({ initialEntries: ["/intents"] })
    const view = renderApp("/intents", history)
    await screen.findByText("Хранить интенты")

    vi.useFakeTimers()
    try {
      fireEvent.change(screen.getByLabelText("Поиск по намерениям"), {
        target: { value: "хранить" },
      })
      expect((view.router.state.location.search as { q?: string }).q).toBeUndefined()
      expect(history.length).toBe(1)

      await act(async () => {
        await vi.advanceTimersByTimeAsync(179)
      })
      expect((view.router.state.location.search as { q?: string }).q).toBeUndefined()

      await act(async () => {
        await vi.advanceTimersByTimeAsync(1)
      })
      expect((view.router.state.location.search as { q?: string }).q).toBe("хранить")
      expect(history.length).toBe(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it("shows a dropped intent in the done group", async () => {
    installRoutes({
      list: () =>
        jsonResponse({
          items: [summary({ id: "drop-1", title: "dropped-one", status: "dropped" })],
          nextCursor: null,
        }),
    })
    renderApp("/intents?status=done")

    const link = await screen.findByRole("link", { name: "dropped-one" })
    const row = link.closest(".p-intent-row")
    if (row === null) throw new Error("the dropped intent row is missing")
    expect(
      screen.getByRole("heading", { name: "Завершённые", level: 2 }),
    ).toBeInTheDocument()
    expect(within(row as HTMLElement).getByText("Отброшен")).toBeInTheDocument()
  })

  it("filters by the three state groups", async () => {
    const user = userEvent.setup()
    installRoutes({
      list: () =>
        jsonResponse({
          items: [
            summary({ id: "a1", title: "active-one", status: "building" }),
            summary({ id: "d1", title: "done-one", status: "accepted" }),
          ],
          nextCursor: null,
        }),
    })
    const view = renderApp("/intents")
    await screen.findByText("active-one")

    await user.click(screen.getByRole("button", { name: "Фильтры" }))
    const panel = await screen.findByRole("dialog", { name: "Фильтры" })
    await user.click(within(panel).getByRole("checkbox", { name: "Завершённые" }))
    await waitFor(() => {
      expect((view.router.state.location.search as { status?: string }).status).toBe("done")
    })
    expect(rowTitles()).toEqual(["done-one"])

    await user.click(within(panel).getByRole("checkbox", { name: "В работе" }))
    await waitFor(() => {
      expect((view.router.state.location.search as { status?: string }).status).toBe(
        "active,done",
      )
    })
    expect(rowTitles()).toEqual(["active-one", "done-one"])
  })

  it("opens only the real-data filters", async () => {
    const user = userEvent.setup()
    installRoutes()
    const view = renderApp("/intents")
    await screen.findByText("Хранить интенты")

    await user.click(screen.getByRole("button", { name: "Фильтры" }))
    const panel = await screen.findByRole("dialog", { name: "Фильтры" })

    expect(within(panel).getAllByRole("checkbox")).toHaveLength(3)
    expect(within(panel).getByRole("checkbox", { name: "В работе" })).toBeInTheDocument()
    expect(within(panel).getByRole("checkbox", { name: "В очереди" })).toBeInTheDocument()
    expect(within(panel).getByRole("checkbox", { name: "Завершённые" })).toBeInTheDocument()

    const projectTrigger = within(panel).getByRole("button", { name: "Проект Все" })
    const stageTrigger = within(panel).getByRole("button", { name: "Этап Все" })
    expect(projectTrigger).toHaveAttribute("aria-haspopup", "listbox")
    expect(stageTrigger).toHaveAttribute("aria-haspopup", "listbox")

    await user.click(projectTrigger)
    const projectMenu = await within(panel).findByRole("listbox", { name: "Проект" })
    expect(
      within(projectMenu)
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["Все", "Alpha", "Beta"])
    await user.click(within(projectMenu).getByRole("option", { name: "Alpha" }))
    await waitFor(() => {
      expect((view.router.state.location.search as { project?: string }).project).toBe("alpha")
    })

    await user.click(within(panel).getByRole("button", { name: "Этап Все" }))
    const stageMenu = await within(panel).findByRole("listbox", { name: "Этап" })
    expect(within(stageMenu).getAllByRole("option")).toHaveLength(STAGE_KINDS.length + 1)
    await user.click(within(stageMenu).getByRole("option", { name: "Сборка" }))
    await waitFor(() => {
      expect((view.router.state.location.search as { stage?: string }).stage).toBe("build")
    })

    expect(within(panel).queryByText("Люди")).toBeNull()
    expect(within(panel).queryByText("Дата")).toBeNull()
  })

  it("reveals eight rows and four more from the sentinel", async () => {
    installRoutes({ list: () => jsonResponse({ items: fourteen(), nextCursor: null }) })
    renderApp("/intents")
    await screen.findByText("Намерение 1")

    expect(document.querySelectorAll(".p-intent-row")).toHaveLength(8)
    expect(screen.getByText("Прокрутите, чтобы загрузить ещё")).toBeInTheDocument()

    await triggerSentinel()
    expect(document.querySelectorAll(".p-intent-row")).toHaveLength(12)

    await triggerSentinel()
    expect(document.querySelectorAll(".p-intent-row")).toHaveLength(14)
    expect(screen.getByText("Это все намерения")).toBeInTheDocument()
  })

  it("appends rows without reordering the visible prefix", async () => {
    installRoutes({ list: () => jsonResponse({ items: fourteen(), nextCursor: null }) })
    renderApp("/intents")
    await screen.findByText("Намерение 1")

    const prefix = rowTitles()
    expect(prefix).toHaveLength(8)

    await triggerSentinel()
    expect(rowTitles()).toHaveLength(12)
    expect(rowTitles().slice(0, 8)).toEqual(prefix)
  })

  it("loads every cursor page and accumulates the rows", async () => {
    const fetchMock = installRoutes({
      list: (url) => {
        if (url.searchParams.get("cursor") === "cursor-2") {
          return jsonResponse({
            items: [
              summary({
                id: "i2",
                title: "Второе намерение",
                activeSince: "2026-01-01T00:00:00.000Z",
              }),
            ],
            nextCursor: null,
          })
        }
        return jsonResponse({
          items: [
            summary({
              id: "i1",
              title: "Хранить интенты",
              activeSince: "2026-01-02T00:00:00.000Z",
            }),
          ],
          nextCursor: "cursor-2",
        })
      },
    })
    renderApp("/intents?project=alpha&stage=build")
    await screen.findByText("Второе намерение")

    const requests = urlsFor(fetchMock, "/api/intents")
    expect(requests).toHaveLength(2)
    const second = requests[1]
    expect(second?.searchParams.get("cursor")).toBe("cursor-2")
    expect(second?.searchParams.get("project")).toBe("alpha")
    expect(second?.searchParams.get("stage")).toBe("build")
    expect(second?.searchParams.get("limit")).toBe("50")
    expect(rowTitles()).toEqual(["Хранить интенты", "Второе намерение"])
  })

  it("shows the empty state when there are no intents", async () => {
    installRoutes({ list: () => jsonResponse({ items: [], nextCursor: null }) })
    renderApp("/intents")
    expect(await screen.findByText("Пока ни одного намерения.")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Сбросить фильтры" })).toBeNull()
  })

  it("shows the filtered empty state and resets the filters", async () => {
    const user = userEvent.setup()
    installRoutes({ list: () => jsonResponse({ items: [], nextCursor: null }) })
    const view = renderApp("/intents?q=нет")
    expect(await screen.findByText("Ничего не найдено")).toBeInTheDocument()
    expect(screen.getByText("Попробуйте изменить запрос или сбросить фильтры.")).toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: "Сбросить фильтры" }))
    await waitFor(() => {
      expect(view.router.state.location.search).toEqual({})
    })
    expect(await screen.findByText("Пока ни одного намерения.")).toBeInTheDocument()
  })

  it("shows only the current user's intents by default", async () => {
    installRoutes({
      list: () =>
        jsonResponse({
          items: [
            ...authorPair(),
          ],
          nextCursor: null,
        }),
    })
    const view = renderApp("/intents")

    expect(await screen.findByRole("link", { name: "Моё намерение" })).toBeInTheDocument()
    expect(rowTitles()).toEqual(["Моё намерение"])
    expect(view.router.state.location.search).toEqual({})
    expect(document.querySelector(".p-skeleton")).toBeNull()
  })

  it("shows the skeleton while the me context loads", async () => {
    let releaseList: (response: Response) => void = () => undefined
    let releaseContext: (response: Response) => void = () => undefined
    const pendingList = new Promise<Response>((resolve) => {
      releaseList = resolve
    })
    const pendingContext = new Promise<Response>((resolve) => {
      releaseContext = resolve
    })
    installRoutes({
      context: () => pendingContext,
      list: () => pendingList,
    })
    const view = renderApp("/intents")

    releaseList(
      jsonResponse({
        items: [
          ...authorPair(),
        ],
        nextCursor: null,
      }),
    )
    await waitFor(() => {
      expect(
        view.queryClient.getQueryState(
          readModelKeys.intents({ project: undefined, stage: undefined, limit: 50 }),
        )?.status,
      ).toBe("success")
    })
    expect(document.querySelectorAll(".p-skeleton").length).toBeGreaterThanOrEqual(1)
    expect(screen.queryByText("У вас пока нет намерений")).toBeNull()
    expect(rowTitles()).toEqual([])

    releaseContext(jsonResponse(meContext))

    await waitFor(() => {
      expect(rowTitles()).toEqual(["Моё намерение"])
    })
    expect(document.querySelector(".p-skeleton")).toBeNull()
  })

  it("offers all when the me context fails", async () => {
    const user = userEvent.setup()
    installRoutes({
      context: () => jsonResponse({ code: "INTERNAL", message: "boom" }, 500),
      list: () =>
        jsonResponse({
          items: [
            ...authorPair(),
          ],
          nextCursor: null,
        }),
    })
    const view = renderApp("/intents")

    expect(await screen.findByText("У вас пока нет намерений")).toBeInTheDocument()
    expect(screen.queryByRole("link", { name: "Чужое намерение" })).toBeNull()

    await user.click(screen.getByRole("button", { name: "Все" }))

    await waitFor(() => {
      expect(view.router.state.location.search).toEqual({ author: "all" })
    })
    expect(await screen.findByRole("link", { name: "Чужое намерение" })).toBeInTheDocument()
    expect(rowTitles()).toEqual(["Моё намерение", "Чужое намерение"])
  })

  it("switches to all authors and writes author=all", async () => {
    const user = userEvent.setup()
    installRoutes({
      list: () =>
        jsonResponse({
          items: [
            ...authorPair(),
          ],
          nextCursor: null,
        }),
    })
    const view = renderApp("/intents")
    await screen.findByRole("link", { name: "Моё намерение" })
    expect(rowTitles()).toEqual(["Моё намерение"])

    await user.click(screen.getByRole("button", { name: "Фильтры" }))
    const panel = await screen.findByRole("dialog", { name: "Фильтры" })
    await user.click(within(panel).getByRole("button", { name: "Автор Мои" }))
    const menu = await within(panel).findByRole("listbox", { name: "Автор" })
    await user.click(within(menu).getByRole("option", { name: "Все" }))

    await waitFor(() => {
      expect(view.router.state.location.search).toEqual({ author: "all" })
    })
    expect(rowTitles()).toEqual(["Моё намерение", "Чужое намерение"])
    expect(screen.getByText("Фильтры · 1")).toBeInTheDocument()
  })

  it("keeps the author when the search changes", async () => {
    const user = userEvent.setup()
    installRoutes({
      list: () =>
        jsonResponse({
          items: [
            ...authorPair(),
          ],
          nextCursor: null,
        }),
    })
    const view = renderApp("/intents?author=all")
    await screen.findByRole("link", { name: "Чужое намерение" })
    expect(rowTitles()).toEqual(["Моё намерение", "Чужое намерение"])

    await user.type(screen.getByLabelText("Поиск по намерениям"), "zzz")

    await waitFor(() => {
      expect(view.router.state.location.search).toEqual({ author: "all", q: "zzz" })
    })
    expect(screen.getByText("Фильтры · 1")).toBeInTheDocument()
  })

  it("lists one option per author in name order and filters by one author", async () => {
    const user = userEvent.setup()
    installRoutes({
      list: () =>
        jsonResponse({
          items: [
            summary({ id: "mine", title: "Моё намерение", author: ownAuthor }),
            summary({
              id: "grace-1",
              title: "Первое Грейс",
              status: "planned",
              createdAt: "2026-01-01T00:00:00.000Z",
              author: graceAuthor,
            }),
            summary({
              id: "grace-2",
              title: "Второе Грейс",
              status: "planned",
              createdAt: "2026-01-01T00:01:00.000Z",
              author: graceAuthor,
            }),
            summary({ id: "alan", title: "Намерение Алана", author: alanAuthor }),
          ],
          nextCursor: null,
        }),
    })
    const view = renderApp("/intents?author=all")
    await screen.findByRole("link", { name: "Намерение Алана" })

    await user.click(screen.getByRole("button", { name: "Фильтры · 1" }))
    const panel = await screen.findByRole("dialog", { name: "Фильтры · 1" })
    await user.click(within(panel).getByRole("button", { name: "Автор Все" }))
    const menu = await within(panel).findByRole("listbox", { name: "Автор" })
    expect(
      within(menu)
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["Мои", "Все", "Ada Lovelace", "Alan Turing", "Grace Hopper"])

    await user.click(within(menu).getByRole("option", { name: "Grace Hopper" }))

    await waitFor(() => {
      expect(view.router.state.location.search).toEqual({ author: graceUserId })
    })
    expect(rowTitles()).toEqual(["Первое Грейс", "Второе Грейс"])
  })

  it("counts the author filter and resets to mine", async () => {
    const user = userEvent.setup()
    installRoutes({
      list: () =>
        jsonResponse({
          items: [
            ...authorPair(),
          ],
          nextCursor: null,
        }),
    })
    const view = renderApp("/intents")
    await screen.findByRole("link", { name: "Моё намерение" })
    expect(screen.getByText("Фильтры")).toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: "Фильтры" }))
    const panel = await screen.findByRole("dialog", { name: "Фильтры" })
    expect(
      within(panel).getByText("Фильтры по проекту, состоянию, этапу и автору."),
    ).toBeInTheDocument()

    await user.click(within(panel).getByRole("button", { name: "Автор Мои" }))
    await user.click(
      await within(panel).findByRole("option", { name: "Все" }),
    )
    await waitFor(() => {
      expect(view.router.state.location.search).toEqual({ author: "all" })
    })
    expect(screen.getByText("Фильтры · 1")).toBeInTheDocument()

    await user.click(within(panel).getByRole("button", { name: "Автор Все" }))
    await user.click(
      await within(panel).findByRole("option", { name: "Grace Hopper" }),
    )
    await waitFor(() => {
      expect(view.router.state.location.search).toEqual({ author: graceUserId })
    })
    expect(screen.getByText("Фильтры · 1")).toBeInTheDocument()

    await user.click(within(panel).getByRole("button", { name: "Сбросить фильтры" }))

    await waitFor(() => {
      expect(view.router.state.location.search).toEqual({})
    })
    expect(screen.getByText("Фильтры")).toBeInTheDocument()
    expect(rowTitles()).toEqual(["Моё намерение"])
  })

  it("shows the priority badge and the author on every row", async () => {
    installRoutes({
      list: () =>
        jsonResponse({
          items: [
            summary({ id: "urgent", title: "Срочное", priority: "urgent", author: ownAuthor }),
            summary({ id: "high", title: "Высокое", priority: "high", author: graceAuthor }),
            summary({ id: "normal", title: "Обычное", priority: "normal", author: ownAuthor }),
            summary({ id: "low", title: "Низкое", priority: "low", author: graceAuthor }),
            summary({
              id: "done",
              title: "Завершённое",
              status: "accepted",
              acceptedAt: "2026-01-01T00:05:00.000Z",
              priority: "normal",
              author: ownAuthor,
            }),
          ],
          nextCursor: null,
        }),
    })
    renderApp("/intents?author=all")
    await screen.findByRole("link", { name: "Срочное" })

    const row = (title: string): HTMLElement => {
      const link = screen.getByRole("link", { name: title })
      const element = link.closest(".p-intent-row")
      if (element === null) throw new Error(`the ${title} row is missing`)
      return element as HTMLElement
    }

    expect(row("Срочное").querySelector(".badge--danger")?.textContent).toBe("Срочный")
    expect(row("Высокое").querySelector(".badge--warning")?.textContent).toBe("Высокий")
    expect(row("Обычное").querySelector(".badge--neutral")?.textContent).toBe("Обычный")
    expect(row("Низкое").querySelector(".badge--neutral")?.textContent).toBe("Низкий")
    expect(within(row("Срочное")).getByText("Ada Lovelace")).toBeInTheDocument()
    expect(within(row("Высокое")).getByText("Grace Hopper")).toBeInTheDocument()

    const done = row("Завершённое")
    expect(done.querySelector(".p-intent-row__meta .badge--success")?.textContent).toBe("Принят")
    expect(within(done).getByText("Ada Lovelace")).toBeInTheDocument()
  })

  it("offers all when mine hides every intent", async () => {
    const user = userEvent.setup()
    installRoutes({
      list: () =>
        jsonResponse({
          items: [summary({ id: "other", title: "Чужое намерение", author: graceAuthor })],
          nextCursor: null,
        }),
    })
    const view = renderApp("/intents")

    expect(await screen.findByText("У вас пока нет намерений")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Сбросить фильтры" })).toBeNull()

    await user.click(screen.getByRole("button", { name: "Все" }))

    await waitFor(() => {
      expect(view.router.state.location.search).toEqual({ author: "all" })
    })
    expect(await screen.findByRole("link", { name: "Чужое намерение" })).toBeInTheDocument()
  })

  it("keeps the filtered empty state with loaded rows and resets to mine", async () => {
    const user = userEvent.setup()
    installRoutes({
      list: () =>
        jsonResponse({
          items: [
            ...authorPair(),
          ],
          nextCursor: null,
        }),
    })
    const view = renderApp("/intents?q=zzz")

    expect(await screen.findByText("Ничего не найдено")).toBeInTheDocument()
    expect(screen.getByText("Попробуйте изменить запрос или сбросить фильтры.")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Сбросить фильтры" })).toBeInTheDocument()
    expect(screen.queryByText("У вас пока нет намерений")).toBeNull()

    await user.click(screen.getByRole("button", { name: "Сбросить фильтры" }))

    await waitFor(() => {
      expect(view.router.state.location.search).toEqual({})
    })
    expect(await screen.findByRole("link", { name: "Моё намерение" })).toBeInTheDocument()
    expect(rowTitles()).toEqual(["Моё намерение"])
  })

  it("keeps an unknown author token and shows the filtered empty state", async () => {
    const user = userEvent.setup()
    const unknownAuthor = "00000000-0000-4000-8000-000000000099"
    installRoutes({
      list: () =>
        jsonResponse({
          items: [
            ...authorPair(),
          ],
          nextCursor: null,
        }),
    })
    const view = renderApp(`/intents?author=${unknownAuthor}`)

    expect(await screen.findByText("Ничего не найдено")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Сбросить фильтры" })).toBeInTheDocument()
    expect(document.querySelectorAll(".p-intent-row")).toHaveLength(0)
    expect(view.router.state.location.search).toEqual({ author: unknownAuthor })

    await user.click(screen.getByRole("button", { name: "Фильтры · 1" }))
    const panel = await screen.findByRole("dialog", { name: "Фильтры · 1" })
    expect(
      within(panel).getByRole("button", { name: "Автор Неизвестный автор" }),
    ).toBeInTheDocument()
  })

  it("restores the author filter and the reveal height from the URL", async () => {
    const user = userEvent.setup()
    const rows = Array.from({ length: 14 }, (_, index) =>
      summary({
        id: `grace-${String(index)}`,
        title: `Намерение ${String(index + 1)}`,
        status: "planned",
        author: graceAuthor,
        createdAt: `2026-01-01T00:${String(index).padStart(2, "0")}:00.000Z`,
      }),
    )
    installRoutes({ list: () => jsonResponse({ items: rows, nextCursor: null }) })
    const key = canonicalSearch({ author: graceUserId })
    writeReveal(key, 12)
    try {
      renderApp(`/intents?author=${graceUserId}`)

      await screen.findByRole("link", { name: "Намерение 1" })
      expect(document.querySelectorAll(".p-intent-row")).toHaveLength(12)

      await user.click(screen.getByRole("button", { name: "Фильтры · 1" }))
      const panel = await screen.findByRole("dialog", { name: "Фильтры · 1" })
      expect(
        within(panel).getByRole("button", { name: "Автор Grace Hopper" }),
      ).toBeInTheDocument()
    } finally {
      resetReveal(key)
    }
  })

  it("shows the skeleton while the pages load", async () => {
    installRoutes({ list: () => new Promise<Response>(() => undefined) })
    const view = renderApp("/intents")
    await waitFor(() => {
      expect(view.container.querySelectorAll(".p-skeleton").length).toBeGreaterThanOrEqual(1)
    })
    expect(document.querySelector(".p-screen__section[aria-busy='true']")).not.toBeNull()
    expect(document.querySelectorAll(".p-intent-row")).toHaveLength(0)
  })

  it("shows the error banner and retries the first page", async () => {
    let attempts = 0
    const fetchMock = installRoutes({
      list: () => {
        attempts += 1
        return attempts === 1
          ? jsonResponse({ code: "INTERNAL", message: "boom" }, 500)
          : jsonResponse(intentSummaryList)
      },
    })
    const user = userEvent.setup()
    renderApp("/intents")

    expect(
      await screen.findByText("Не получилось загрузить. Повторите попытку."),
    ).toBeInTheDocument()
    expect(document.querySelectorAll(".p-intent-row")).toHaveLength(0)

    await user.click(screen.getByRole("button", { name: "Повторить" }))
    expect(await screen.findByRole("link", { name: "Хранить интенты" })).toBeInTheDocument()
    expect(urlsFor(fetchMock, "/api/intents")).toHaveLength(2)
  })

  it("shows only the error banner when a later cursor page fails", async () => {
    installRoutes({
      list: (url) =>
        url.searchParams.get("cursor") === "cursor-2"
          ? jsonResponse({ code: "INTERNAL", message: "boom" }, 500)
          : jsonResponse({
              items: [summary({ id: "i1", title: "Хранить интенты" })],
              nextCursor: "cursor-2",
            }),
    })
    renderApp("/intents")

    expect(
      await screen.findByText("Не получилось загрузить. Повторите попытку."),
    ).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Повторить" })).toBeInTheDocument()
    expect(document.querySelectorAll(".p-intent-row")).toHaveLength(0)
    expect(document.querySelector(".p-skeleton")).toBeNull()
    expect(document.querySelector(".p-screen__section[aria-busy='true']")).toBeNull()
  })

  it("keeps the cached rows and the stale banner when a refetch fails", async () => {
    let fail = false
    installRoutes({
      list: () =>
        fail ? Promise.reject(new Error("offline")) : jsonResponse(intentSummaryList),
    })
    const view = renderApp("/intents")
    await screen.findByRole("link", { name: "Хранить интенты" })

    fail = true
    await act(async () => {
      await view.queryClient.invalidateQueries({ queryKey: ["intents"] })
    })

    expect(
      await screen.findByText("Нет связи. Показаны последние загруженные данные."),
    ).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Хранить интенты" })).toBeInTheDocument()
  })

  it("creates an intent for an editor with the new intent action", async () => {
    const user = userEvent.setup()
    const bodies: unknown[] = []
    installRoutes({
      context: withAlphaRole("editor"),
      created: (body) => bodies.push(body),
    })
    renderApp("/intents?project=alpha")
    await screen.findByRole("link", { name: "Хранить интенты" })

    await user.click(within(main()).getByRole("button", { name: "Новое намерение" }))
    const dialog = await screen.findByRole("dialog", { name: "Новый интент" })
    await user.type(within(dialog).getByLabelText("Название"), "Хранить интенты")
    await user.type(
      within(dialog).getByLabelText("Намерение"),
      "Нужно хранить интенты и их историю.",
    )
    await user.click(within(dialog).getByRole("button", { name: "Создать интент" }))

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull()
    })
    expect(bodies).toEqual([
      {
        title: "Хранить интенты",
        statement: "Нужно хранить интенты и их историю.",
        priority: "normal",
      },
    ])
  })

  it("renders the viewer read-only state", async () => {
    installRoutes({ context: withAlphaRole("viewer") })
    renderApp("/intents?project=alpha")
    await screen.findByText("Создавать интенты может редактор или владелец проекта.")
    expect(within(main()).queryByRole("button", { name: "Новое намерение" })).toBeNull()
  })

  it("restores the state filter and the reveal height from the URL", async () => {
    const done = Array.from({ length: 14 }, (_, index) =>
      summary({
        id: `done-${String(index)}`,
        title: `Хранить интенты ${String(index + 1)}`,
        status: "accepted",
        acceptedAt: `2026-01-01T00:${String(index).padStart(2, "0")}:00.000Z`,
      }),
    )
    const active = [summary({ id: "active-1", title: "Чинить сборку", status: "building" })]
    installRoutes({ list: () => jsonResponse({ items: [...active, ...done], nextCursor: null }) })
    const key = canonicalSearch({ status: ["done"] })
    writeReveal(key, 12)
    try {
      renderApp("/intents?status=done")
      await screen.findByRole("link", { name: "Хранить интенты 14" })

      expect(
        screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent),
      ).toEqual(["Завершённые"])
      expect(document.querySelectorAll(".p-intent-row")).toHaveLength(12)
      expect(rowTitles()).not.toContain("Чинить сборку")
      expect(screen.getByText("· 14")).toBeInTheDocument()
    } finally {
      resetReveal(key)
    }
  })
})
