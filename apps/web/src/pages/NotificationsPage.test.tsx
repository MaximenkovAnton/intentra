import { act, configure, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { beforeEach, describe, expect, it } from "vitest"
import type { NotificationItem } from "../api/types"
import { i18n } from "../i18n"
import { installApiMock, jsonResponse } from "../test/apiMock"
import type { RouteHandler } from "../test/apiMock"
import { intentId, meContext, project, user } from "../test/fixtures"
import { installShellApi } from "../test/miniRouter"
import { renderApp } from "../test/render"

configure({ asyncUtilTimeout: 5_000 })

type ApiMock = ReturnType<typeof installApiMock>

const emptyList = { items: [], nextCursor: null, unreadCount: 0 }

const notification = (
  overrides: Partial<NotificationItem> & Pick<NotificationItem, "id" | "title">,
): NotificationItem => ({
  kind: "escalation",
  status: "unread",
  workspaceId: null,
  project: { id: "00000000-0000-4000-8000-000000000011", key: "alpha", name: "Alpha" },
  projectKeys: ["alpha"],
  intentId,
  runnerId: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  readAt: null,
  resolvedAt: null,
  ...overrides,
})

const escalationRow = notification({
  id: "00000000-0000-4000-8000-000000000021",
  title: "Alpha rollout",
  kind: "escalation",
})

const acceptanceRow = notification({
  id: "00000000-0000-4000-8000-000000000022",
  title: "Beta acceptance",
  kind: "acceptance",
  createdAt: "2026-01-02T00:00:00.000Z",
})

const inboxRows = { items: [acceptanceRow, escalationRow], nextCursor: null, unreadCount: 2 }

const baseRoutes = (): Record<string, RouteHandler> => ({
  "GET /api/auth/me": () => jsonResponse(user),
  "GET /api/me/context": () => jsonResponse(meContext),
  "GET /api/projects": () => jsonResponse({ items: [project], nextCursor: null }),
})

const install = (routes: Record<string, RouteHandler> = {}): ApiMock => {
  installShellApi()
  return installApiMock({ ...baseRoutes(), ...routes })
}

const deferredResponse = (): { promise: Promise<Response>; resolve: (value: Response) => void } => {
  let resolve: (value: Response) => void = () => undefined
  const promise = new Promise<Response>((next) => {
    resolve = next
  })
  return { promise, resolve }
}

const listCalls = (mock: ApiMock): Request[] =>
  mock.mock.calls
    .map(([request]) => request)
    .filter((request) => new URL(request.url, "http://localhost").pathname === "/api/notifications")

const patchCalls = (mock: ApiMock): Request[] =>
  mock.mock.calls
    .map(([request]) => request)
    .filter((request) => request.method === "PATCH")

describe("NotificationsPage", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("ru")
  })

  it("renders the inbox states", async () => {
    const pending = deferredResponse()
    install({
      "GET /api/notifications": (request) => {
        const url = new URL(request.url, "http://localhost")
        if (url.searchParams.get("sort") === "unread_first") {
          return jsonResponse(inboxRows)
        }
        return pending.promise
      },
      "GET /api/notifications/unread-count": () => jsonResponse({ count: 2 }),
    })

    const loadingView = renderApp("/notifications")

    expect(await screen.findByRole("heading", { level: 1, name: "Уведомления" })).toBeInTheDocument()
    expect(loadingView.container.querySelector('[aria-busy="true"]')).not.toBeNull()
    expect(loadingView.container.querySelectorAll(".p-skeleton").length).toBeGreaterThan(0)

    await act(async () => {
      pending.resolve(jsonResponse(emptyList))
    })
    expect(await screen.findByText("Новых уведомлений нет…")).toBeInTheDocument()
    loadingView.unmount()

    let coldCalls = 0
    install({
      "GET /api/notifications": (request) => {
        const url = new URL(request.url, "http://localhost")
        if (url.searchParams.get("sort") === "unread_first") return jsonResponse(inboxRows)
        coldCalls += 1
        return coldCalls === 1
          ? jsonResponse({ code: "INTERNAL", message: "boom" }, 500)
          : jsonResponse(emptyList)
      },
      "GET /api/notifications/unread-count": () => jsonResponse({ count: 0 }),
    })
    const userEventApi = userEvent.setup()
    const coldView = renderApp("/notifications")

    expect(
      await screen.findByText("Не получилось загрузить журнал уведомлений."),
    ).toBeInTheDocument()
    await userEventApi.click(screen.getByRole("button", { name: "Повторить" }))
    expect(await screen.findByText("Новых уведомлений нет…")).toBeInTheDocument()
    coldView.unmount()

    let failLists = false
    install({
      "GET /api/notifications": (request) => {
        const url = new URL(request.url, "http://localhost")
        if (url.searchParams.get("sort") === "unread_first") return jsonResponse(inboxRows)
        return failLists
          ? jsonResponse({ code: "INTERNAL", message: "boom" }, 500)
          : jsonResponse(inboxRows)
      },
      "GET /api/notifications/unread-count": () => jsonResponse({ count: 2 }),
    })
    const cachedView = renderApp("/notifications")

    expect(await screen.findByText("Alpha rollout")).toBeInTheDocument()
    failLists = true
    await act(async () => {
      await cachedView.queryClient.refetchQueries({ queryKey: ["notifications", "list"] })
    })
    expect(
      await screen.findByText("Нет связи. Показаны последние загруженные данные."),
    ).toBeInTheDocument()
    expect(screen.getByText("Alpha rollout")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Повторить" })).toBeInTheDocument()
    cachedView.unmount()

    install({
      "GET /api/notifications": (request) => {
        const url = new URL(request.url, "http://localhost")
        if (url.searchParams.get("sort") === "unread_first") return jsonResponse(inboxRows)
        return jsonResponse(inboxRows)
      },
      "GET /api/notifications/unread-count": () => jsonResponse({ count: 2 }),
    })
    renderApp("/notifications")
    expect(await screen.findByText("Alpha rollout")).toBeInTheDocument()

    await act(async () => {
      window.dispatchEvent(new Event("offline"))
    })
    expect(
      await screen.findByText("Нет связи. Показаны последние загруженные данные."),
    ).toBeInTheDocument()

    await act(async () => {
      window.dispatchEvent(new Event("online"))
    })
    await waitFor(() => {
      expect(
        screen.queryByText("Нет связи. Показаны последние загруженные данные."),
      ).toBeNull()
    })
  })

  it("filters unread and marks a row read optimistically with rollback", async () => {
    const firstPatch = deferredResponse()
    const secondPatch = deferredResponse()
    const patches = [firstPatch, secondPatch]
    let patchIndex = 0
    const mock = install({
      "GET /api/notifications": (request) => {
        const url = new URL(request.url, "http://localhost")
        if (url.searchParams.get("sort") === "unread_first") return jsonResponse(inboxRows)
        return jsonResponse(inboxRows)
      },
      "GET /api/notifications/unread-count": () => jsonResponse({ count: 2 }),
      [`PATCH /api/notifications/${escalationRow.id}/read`]: () => {
        const next = patches[patchIndex]
        patchIndex += 1
        if (next === undefined) throw new Error("unexpected mark-read request")
        return next.promise
      },
    })
    const userEventApi = userEvent.setup()

    const view = renderApp("/notifications")

    expect(await screen.findByText("Alpha rollout")).toBeInTheDocument()
    expect(screen.getByText("Непрочитанных: 2")).toBeInTheDocument()

    await userEventApi.click(screen.getByRole("tab", { name: "Непрочитанные" }))
    await waitFor(() => {
      expect(
        listCalls(mock).some(
          (request) => new URL(request.url, "http://localhost").searchParams.get("unread") === "true",
        ),
      ).toBe(true)
    })

    const row = screen.getByText("Alpha rollout").closest("a")
    if (row === null) throw new Error("expected a notification row link")
    expect(row.getAttribute("data-status")).toBe("unread")

    await userEventApi.click(row)

    await waitFor(() => {
      expect(screen.getByText("Alpha rollout").closest("a")?.getAttribute("data-status")).toBe(
        "read",
      )
    })
    expect(screen.getByText("Непрочитанных: 1")).toBeInTheDocument()
    expect(view.router.state.location.pathname).toBe("/notifications")

    await act(async () => {
      firstPatch.resolve(jsonResponse({ code: "INTERNAL", message: "boom" }, 500))
    })

    await waitFor(() => {
      expect(screen.getByText("Alpha rollout").closest("a")?.getAttribute("data-status")).toBe(
        "unread",
      )
    })
    expect(screen.getByText("Непрочитанных: 2")).toBeInTheDocument()
    expect(screen.getByRole("alert")).toHaveTextContent("Не удалось отметить прочитанным")
    expect(view.router.state.location.pathname).toBe("/notifications")
    expect(patchCalls(mock)).toHaveLength(1)
    expect(new URL(patchCalls(mock)[0]?.url ?? "", "http://localhost").pathname).toBe(
      `/api/notifications/${escalationRow.id}/read`,
    )

    const reopened = screen.getByText("Alpha rollout").closest("a")
    if (reopened === null) throw new Error("expected a notification row link")
    await userEventApi.click(reopened)
    await waitFor(() => {
      expect(patchCalls(mock)).toHaveLength(2)
    })
    expect(view.router.state.location.pathname).toBe("/notifications")

    await act(async () => {
      secondPatch.resolve(
        jsonResponse({
          id: escalationRow.id,
          status: "read",
          readAt: "2026-01-01T00:00:01.000Z",
          unreadCount: 1,
        }),
      )
    })

    await waitFor(() => {
      expect(view.router.state.location.pathname).toBe(`/intents/${intentId}`)
    })
  })

  it("keeps the cached inbox when a refetch fails", async () => {
    let fail = false
    install({
      "GET /api/notifications": () =>
        fail
          ? jsonResponse({ code: "INTERNAL", message: "boom" }, 500)
          : jsonResponse(inboxRows),
      "GET /api/notifications/unread-count": () => jsonResponse({ count: 2 }),
    })
    const view = renderApp("/notifications")

    expect(await screen.findByText("Alpha rollout")).toBeInTheDocument()
    fail = true
    await act(async () => {
      await view.queryClient.refetchQueries({ queryKey: ["notifications", "list"] })
    })

    expect(
      await screen.findByText("Нет связи. Показаны последние загруженные данные."),
    ).toBeInTheDocument()
    expect(screen.getByText("Alpha rollout")).toBeInTheDocument()
  })
})
