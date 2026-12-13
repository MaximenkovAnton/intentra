import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { NotificationItem } from "../api/types"
import { i18n } from "../i18n"
import { installApiMock, jsonResponse } from "../test/apiMock"
import type { RouteHandler } from "../test/apiMock"
import { meContext, user } from "../test/fixtures"
import { renderApp } from "../test/render"

const intentA = "00000000-0000-4000-8000-000000000101"
const intentB = "00000000-0000-4000-8000-000000000102"
const intentC = "00000000-0000-4000-8000-000000000103"
const questionId = "00000000-0000-4000-8000-000000000201"
const runnerId = "00000000-0000-4000-8000-000000000301"

const notification = (
  overrides: Partial<NotificationItem> & Pick<NotificationItem, "id" | "kind" | "title" | "status">,
): NotificationItem => ({
  workspaceId: null,
  project: { id: "00000000-0000-4000-8000-000000000011", key: "alpha", name: "Alpha" },
  projectKeys: ["alpha"],
  intentId: null,
  questionId: null,
  taskId: null,
  runnerId: null,
  createdAt: "2026-12-12T09:00:00.000Z",
  readAt: "2026-12-12T09:05:00.000Z",
  resolvedAt: null,
  ...overrides,
})

const journalRows: NotificationItem[] = [
  notification({
    id: "00000000-0000-4000-8000-000000000601",
    kind: "escalation",
    title: "Alpha question",
    status: "resolved",
    intentId: intentA,
    questionId,
    resolvedAt: "2026-12-12T09:30:00.000Z",
  }),
  notification({
    id: "00000000-0000-4000-8000-000000000602",
    kind: "acceptance",
    title: "Beta acceptance",
    status: "read",
    intentId: intentB,
    createdAt: "2026-12-12T08:00:00.000Z",
  }),
  notification({
    id: "00000000-0000-4000-8000-000000000603",
    kind: "gate_failed",
    title: "Gamma gate",
    status: "read",
    intentId: intentC,
    taskId: "task-1",
    createdAt: "2026-12-12T07:00:00.000Z",
  }),
  notification({
    id: "00000000-0000-4000-8000-000000000604",
    kind: "runner_offline",
    title: "build-box",
    status: "read",
    projectKeys: ["alpha", "beta"],
    runnerId,
    createdAt: "2026-12-12T06:00:00.000Z",
  }),
]

const journalList = {
  items: journalRows,
  nextCursor: null,
  unreadCount: 0,
}

const routes = (list: RouteHandler = () => jsonResponse(journalList)): Record<string, RouteHandler> => ({
  "GET /api/auth/me": () => jsonResponse(user),
  "GET /api/me/context": () => jsonResponse(meContext),
  "GET /api/notifications": list,
  "GET /api/notifications/unread-count": () => jsonResponse({ count: 0 }),
})

type FetchMock = ReturnType<typeof installApiMock>

const listRequests = (mock: FetchMock): URL[] =>
  mock.mock.calls
    .map(([request]) => request)
    .filter(
      (request) =>
        request.method === "GET" &&
        new URL(request.url, "http://localhost").pathname === "/api/notifications",
    )
    .map((request) => new URL(request.url, "http://localhost"))

const rowFor = (title: string): HTMLAnchorElement => {
  const row = screen.getByText(title).closest("a")
  if (row === null) throw new Error(`no anchor row around ${title}`)
  return row as HTMLAnchorElement
}

describe("NotificationsPage", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("ru")
    vi.useFakeTimers({ toFake: ["Date"] })
    vi.setSystemTime(new Date("2026-12-12T12:00:00Z"))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it("lists read and resolved rows by date with no actions and exact targets", async () => {
    const fetchMock = installApiMock(routes())
    renderApp("/notifications")

    expect(await screen.findByRole("heading", { name: "Журнал", level: 1 })).toBeInTheDocument()
    expect(screen.getByText("Решённые и прочитанные уведомления. Действий нет.")).toBeInTheDocument()

    await waitFor(() => {
      expect(
        listRequests(fetchMock).some(
          (url) =>
            url.searchParams.get("status") === "history" &&
            url.searchParams.get("workspace") === "platform",
        ),
      ).toBe(true)
    })
    const journalRequest = listRequests(fetchMock).at(-1)
    if (journalRequest === undefined) throw new Error("expected the Journal request")
    expect(journalRequest.searchParams.get("status")).toBe("history")
    expect(journalRequest.searchParams.get("workspace")).toBe("platform")
    expect(journalRequest.searchParams.get("limit")).toBe("50")

    for (const name of ["Все", "Решённые", "Прочитанные"]) {
      expect(screen.getByRole("button", { name }), name).toBeInTheDocument()
    }

    expect(await screen.findByRole("heading", { name: "Сегодня" })).toBeInTheDocument()
    expect(screen.getAllByText("Решённое")).toHaveLength(1)
    expect(screen.getAllByText("Прочитанное")).toHaveLength(3)

    expect(rowFor("Alpha question")).toHaveAttribute("href", `/intents/${intentA}?q=${questionId}`)
    expect(rowFor("Beta acceptance")).toHaveAttribute("href", `/intents/${intentB}?panel=acceptance`)
    expect(rowFor("Gamma gate")).toHaveAttribute(
      "href",
      `/intents/${intentC}?panel=execution&task=task-1`,
    )
    expect(rowFor("build-box")).toHaveAttribute("href", `/runners?runner=${runnerId}`)

    expect(document.querySelectorAll(".p-notification-row button")).toHaveLength(0)
    expect(
      fetchMock.mock.calls.filter(([request]) => request.method === "PATCH"),
    ).toHaveLength(0)
  })

  it.each([
    ["Решённые", "resolved"],
    ["Прочитанные", "read"],
  ])("requests %s rows with status=%s", async (label, status) => {
    const fetchMock = installApiMock(routes())
    const userEventApi = userEvent.setup({ delay: null, advanceTimers: vi.advanceTimersByTime })
    renderApp("/notifications")

    expect(await screen.findByText("Alpha question")).toBeInTheDocument()
    await userEventApi.click(screen.getByRole("button", { name: label }))

    await waitFor(() => {
      expect(listRequests(fetchMock).at(-1)?.searchParams.get("status")).toBe(status)
    })
    expect(listRequests(fetchMock).at(-1)?.searchParams.get("workspace")).toBe("platform")
  })

  it("groups earlier rows under yesterday and the explicit date", async () => {
    const earlierRows: NotificationItem[] = [
      notification({
        id: "00000000-0000-4000-8000-000000000611",
        kind: "acceptance",
        title: "Today row",
        status: "read",
        intentId: intentA,
        createdAt: "2026-12-12T09:00:00.000Z",
      }),
      notification({
        id: "00000000-0000-4000-8000-000000000612",
        kind: "acceptance",
        title: "Yesterday row",
        status: "read",
        intentId: intentB,
        createdAt: "2026-12-11T12:00:00.000Z",
      }),
      notification({
        id: "00000000-0000-4000-8000-000000000613",
        kind: "acceptance",
        title: "Older row",
        status: "resolved",
        intentId: intentC,
        createdAt: "2026-12-09T12:00:00.000Z",
        resolvedAt: "2026-12-09T13:00:00.000Z",
      }),
    ]
    installApiMock(
      routes(() => jsonResponse({ items: earlierRows, nextCursor: null, unreadCount: 0 })),
    )
    renderApp("/notifications")

    expect(await screen.findByRole("heading", { name: "Сегодня" })).toBeInTheDocument()
    expect(screen.getByRole("heading", { name: "Вчера" })).toBeInTheDocument()
    const olderDay = new Intl.DateTimeFormat("ru", { day: "numeric", month: "long" }).format(
      new Date("2026-12-09T12:00:00.000Z"),
    )
    expect(screen.getByRole("heading", { name: olderDay })).toBeInTheDocument()
  })

  it("shows the empty Journal with the active rows hint", async () => {
    installApiMock(
      routes(() => jsonResponse({ items: [], nextCursor: null, unreadCount: 0 })),
    )
    renderApp("/notifications")

    expect(
      await screen.findByText("Здесь пусто. В журнал попадают решённые уведомления."),
    ).toBeInTheDocument()
    expect(screen.getByText("Активные — в колоколе и «Работе».")).toBeInTheDocument()
  })
})
