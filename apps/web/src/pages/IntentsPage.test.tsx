import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { act, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { i18n } from "../i18n"
import { installApiMock, jsonResponse } from "../test/apiMock"
import type { RouteHandler } from "../test/apiMock"
import { intentDetail, intentSummaryList, member, meContext, project, today } from "../test/fixtures"
import { installShellApi } from "../test/miniRouter"
import { renderApp } from "../test/render"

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

const nativeEventSource = globalThis.EventSource

type TestContext = typeof meContext

const withAlphaRole = (role: "owner" | "editor" | "viewer"): TestContext =>
  ({
    ...meContext,
    projects: meContext.projects.map((item) =>
      item.key === "alpha" ? { ...item, role } : item,
    ),
  }) as TestContext

type FetchMock = ReturnType<typeof installApiMock>

const installRoutes = (
  context: TestContext = meContext,
  overrides: Record<string, RouteHandler> = {},
): FetchMock => {
  installShellApi()
  return installApiMock({
    "GET /api/me/context": () => jsonResponse(context),
    "GET /api/auth/me": () => jsonResponse(context.user),
    "GET /api/today": () => jsonResponse(today),
    "GET /api/projects": () => jsonResponse({ items: [project], nextCursor: null }),
    "GET /api/projects/alpha": () => jsonResponse(project),
    "GET /api/projects/alpha/members": () =>
      jsonResponse({ items: [member("owner")], nextCursor: null }),
    "GET /api/intents": () => jsonResponse(intentSummaryList),
    ...overrides,
  })
}

const urlsFor = (fetchMock: FetchMock, path: string): URL[] =>
  fetchMock.mock.calls
    .map(([request]) => request)
    .filter((request) => request.method.toUpperCase() === "GET")
    .map((request) => new URL(request.url, "http://localhost"))
    .filter((url) => url.pathname === path)

const readStyles = (name: string): string =>
  readFileSync(resolve(process.cwd(), "src/styles", name), "utf8")

const mediaBlock = (css: string, query: string): string => {
  const start = css.indexOf(query)
  if (start < 0) return ""
  const open = css.indexOf("{", start)
  let depth = 0
  for (let index = open; index < css.length; index += 1) {
    const symbol = css[index]
    if (symbol === "{") depth += 1
    if (symbol === "}") {
      depth -= 1
      if (depth === 0) return css.slice(open, index + 1)
    }
  }
  return ""
}

const main = (): HTMLElement => screen.getByRole("main")

describe("IntentsPage", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("ru")
    FakeEventSource.instances = []
    vi.stubGlobal("EventSource", FakeEventSource)
  })

  afterEach(() => {
    vi.stubGlobal("EventSource", nativeEventSource)
    FakeEventSource.instances = []
  })

  it("reads the filters from the URL and requests the read model once", async () => {
    const fetchMock = installRoutes()
    renderApp("/intents?project=alpha&status=building&stage=build")
    const table = await screen.findByRole("table", { name: "Интенты" })
    expect(within(table).getByText("Хранить интенты")).toBeInTheDocument()
    expect(within(table).getByText("Alpha")).toBeInTheDocument()

    const requests = urlsFor(fetchMock, "/api/intents")
    expect(requests).toHaveLength(1)
    const url = requests[0]
    expect(url?.searchParams.get("project")).toBe("alpha")
    expect(url?.searchParams.get("status")).toBe("building")
    expect(url?.searchParams.get("stage")).toBe("build")
    expect(url?.searchParams.get("limit")).toBe("50")
  })

  it("writes a filter change to the URL", async () => {
    const user = userEvent.setup()
    const fetchMock = installRoutes()
    const { router } = renderApp("/intents?project=alpha&status=building&stage=build")
    await screen.findByRole("table", { name: "Интенты" })

    await user.click(within(main()).getByRole("button", { name: /Статус/ }))
    await user.click(screen.getByRole("option", { name: "Принят" }))

    await waitFor(() => {
      expect(router.state.location.search).toEqual({
        project: "alpha",
        status: "accepted",
        stage: "build",
      })
    })
    await waitFor(() => {
      expect(urlsFor(fetchMock, "/api/intents").some((url) => url.searchParams.get("status") === "accepted")).toBe(true)
    })
    const accepted = urlsFor(fetchMock, "/api/intents").find(
      (url) => url.searchParams.get("status") === "accepted",
    )
    expect(accepted?.searchParams.get("project")).toBe("alpha")
    expect(accepted?.searchParams.get("stage")).toBe("build")
  })

  it("renders one semantic table with secondary columns hidden below 768 px", async () => {
    installRoutes()
    renderApp("/intents?project=alpha")
    await screen.findByText("Хранить интенты")

    const tables = screen.getAllByRole("table")
    expect(tables).toHaveLength(1)
    const table = tables[0]
    if (table === undefined) throw new Error("expected the intents table")
    expect(table.querySelector("caption")?.textContent).toBe("Интенты")
    const headers = within(table)
      .getAllByRole("columnheader")
      .map((header) => header.textContent)
    expect(headers).toEqual([
      "Интент",
      "Проект",
      "Статус",
      "Стадия",
      "В работе",
      "Находки",
      "Открыть",
    ])
    const secondary = Array.from(table.querySelectorAll('td[data-priority="secondary"]'))
    expect(secondary.map((cell) => cell.getAttribute("data-label"))).toEqual([
      "Проект",
      "В работе",
      "Находки",
    ])
    const cells = Array.from(table.querySelectorAll("tbody td"))
    expect(cells.length).toBeGreaterThan(0)
    expect(cells.filter((cell) => (cell.getAttribute("data-label") ?? "") === "")).toEqual([])

    const styles = readStyles("primitives.css")
    expect(mediaBlock(styles, "@media (max-width: 767px)")).toContain(
      '[data-priority="secondary"]',
    )
  })

  it("creates an intent for an editor", async () => {
    const user = userEvent.setup()
    const bodies: string[] = []
    installRoutes(withAlphaRole("editor"), {
      "POST /api/projects/alpha/intents": async (request) => {
        bodies.push(await request.text())
        return jsonResponse(intentDetail.intent, 201)
      },
    })
    renderApp("/intents?project=alpha")
    await screen.findByRole("table", { name: "Интенты" })

    await user.click(await within(main()).findByRole("button", { name: "Новый интент" }))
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
      JSON.stringify({
        title: "Хранить интенты",
        statement: "Нужно хранить интенты и их историю.",
      }),
    ])
  })

  it("renders the viewer read-only state", async () => {
    installRoutes(withAlphaRole("viewer"))
    renderApp("/intents?project=alpha")
    await screen.findByText("Создавать интенты может редактор или владелец проекта.")
    expect(within(main()).queryByRole("button", { name: "Новый интент" })).toBeNull()
  })

  it("renders the empty state without the legacy endpoint", async () => {
    const fetchMock = installRoutes(meContext, {
      "GET /api/intents": () => jsonResponse({ items: [], nextCursor: null }),
    })
    renderApp("/intents?project=alpha")
    await screen.findByText("Пока ни одного интента.")
    const legacy = fetchMock.mock.calls
      .map(([request]) => new URL(request.url, "http://localhost"))
      .filter((url) => url.pathname === "/api/projects/alpha/intents")
    expect(legacy).toHaveLength(0)
  })

  it("refetches on an intent event", async () => {
    const fetchMock = installRoutes()
    const { queryClient } = renderApp("/intents")
    await screen.findByText("Хранить интенты")
    const invalidate = vi.spyOn(queryClient, "invalidateQueries")

    const source = FakeEventSource.instances[0]
    if (source === undefined) throw new Error("expected an EventSource")
    expect(source.url).toBe("/api/events")

    await act(async () => {
      source.emit("intent.updated", {
        id: "evt-1",
        type: "intent.updated",
        projectId: project.id,
        at: "2026-01-01T00:00:00.000Z",
      })
    })

    await waitFor(() => {
      expect(urlsFor(fetchMock, "/api/intents")).toHaveLength(2)
    })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["intents"] })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["today"] })
  })

  it("pages with the returned cursor", async () => {
    const user = userEvent.setup()
    const fetchMock = installRoutes(meContext, {
      "GET /api/intents": (request) => {
        const cursor = new URL(request.url, "http://localhost").searchParams.get("cursor")
        return jsonResponse({
          ...intentSummaryList,
          nextCursor: cursor === "cursor-2" ? null : "cursor-2",
        })
      },
    })
    renderApp("/intents?project=alpha")
    await screen.findByRole("table", { name: "Интенты" })
    await user.click(screen.getByRole("button", { name: "Показать ещё" }))

    await waitFor(() => {
      expect(
        urlsFor(fetchMock, "/api/intents").some(
          (url) => url.searchParams.get("cursor") === "cursor-2",
        ),
      ).toBe(true)
    })
  })

  it("opens only the stream the surface needs", async () => {
    installRoutes()
    const first = renderApp("/intents")
    await screen.findByRole("table", { name: "Интенты" })
    expect(FakeEventSource.instances).toHaveLength(1)
    expect(FakeEventSource.instances[0]?.url).toBe("/api/events")
    first.unmount()

    FakeEventSource.instances = []
    renderApp("/intents?project=alpha")
    await screen.findByRole("table", { name: "Интенты" })
    expect(FakeEventSource.instances).toHaveLength(1)
    expect(FakeEventSource.instances[0]?.url).toBe("/api/events")
    expect(FakeEventSource.instances.some((source) => source.url.includes("project="))).toBe(false)
  })

  it("shows skeleton rows while the read model loads", async () => {
    installRoutes(meContext, {
      "GET /api/intents": () => new Promise<Response>(() => undefined),
    })
    const view = renderApp("/intents?project=alpha")

    await waitFor(() => {
      expect(view.container.querySelectorAll(".p-skeleton").length).toBeGreaterThanOrEqual(1)
    })
    expect(view.container.querySelector(".p-screen__section[aria-busy='true']")).not.toBeNull()
  })

  it("shows the error banner and retries the read model", async () => {
    let attempts = 0
    const fetchMock = installRoutes(meContext, {
      "GET /api/intents": () => {
        attempts += 1
        return attempts === 1
          ? jsonResponse({ code: "INTERNAL", message: "boom" }, 500)
          : jsonResponse(intentSummaryList)
      },
    })
    const user = userEvent.setup()
    renderApp("/intents?project=alpha")

    expect(
      await screen.findByText("Не получилось загрузить. Повторите попытку."),
    ).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "Повторить" }))

    expect(await screen.findByRole("table", { name: "Интенты" })).toBeInTheDocument()
    expect(urlsFor(fetchMock, "/api/intents")).toHaveLength(2)
  })

  it("keeps the cached table, the offline banner and the refresh action", async () => {
    installRoutes(withAlphaRole("editor"))
    renderApp("/intents?project=alpha")
    await screen.findByRole("table", { name: "Интенты" })

    await act(async () => {
      window.dispatchEvent(new Event("offline"))
    })

    expect(document.querySelector(".p-banner")?.textContent).toBe(
      "Нет связи. Показаны последние загруженные данные.",
    )
    expect(screen.getByRole("table", { name: "Интенты" })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Обновить" })).toBeEnabled()
    expect(within(main()).getByRole("button", { name: "Новый интент" })).toBeDisabled()

    await act(async () => {
      window.dispatchEvent(new Event("online"))
    })
  })

  it("refetches the filter from the refresh action", async () => {
    const fetchMock = installRoutes()
    const user = userEvent.setup()
    renderApp("/intents?project=alpha")
    await screen.findByRole("table", { name: "Интенты" })

    await user.click(screen.getByRole("button", { name: "Обновить" }))

    await waitFor(() => {
      expect(urlsFor(fetchMock, "/api/intents")).toHaveLength(2)
    })
  })

  it("keeps the cached intents when a refetch fails", async () => {
    let fail = false
    installRoutes(meContext, {
      "GET /api/intents": () =>
        fail ? Promise.reject(new Error("offline")) : jsonResponse(intentSummaryList),
    })
    const user = userEvent.setup()
    renderApp("/intents?project=alpha")

    expect(await screen.findByRole("table", { name: "Интенты" })).toBeInTheDocument()
    fail = true
    await user.click(screen.getByRole("button", { name: "Обновить" }))

    expect(
      await screen.findByText("Нет связи. Показаны последние загруженные данные."),
    ).toBeInTheDocument()
    expect(screen.getByRole("table", { name: "Интенты" })).toBeInTheDocument()
  })
})
