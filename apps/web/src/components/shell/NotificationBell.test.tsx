import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"
import { i18n } from "../../i18n"
import { installApiMock, jsonResponse } from "../../test/apiMock"
import { intentId, meContext } from "../../test/fixtures"
import { renderMiniRouter, SHELL_ROUTES } from "../../test/miniRouter"
import type { NotificationItem } from "../../api/types"
import { NotificationBell } from "./NotificationBell"

const notification = (
  id: string,
  overrides: Partial<NotificationItem> & Pick<NotificationItem, "kind" | "title" | "status">,
): NotificationItem => ({
  id,
  workspaceId: null,
  project: { id: "00000000-0000-4000-8000-000000000011", key: "alpha", name: "Alpha" },
  projectKeys: ["alpha"],
  intentId,
  questionId: null,
  taskId: null,
  runnerId: null,
  createdAt: new Date(Date.now() - 60_000).toISOString(),
  readAt: null,
  resolvedAt: null,
  ...overrides,
})

const rows: NotificationItem[] = [
  notification("00000000-0000-4000-8000-000000000101", {
    kind: "escalation",
    title: "Alpha rollout",
    status: "unread",
  }),
  notification("00000000-0000-4000-8000-000000000102", {
    kind: "acceptance",
    title: "Хранить интенты",
    status: "unread",
  }),
  notification("00000000-0000-4000-8000-000000000103", {
    kind: "gate_failed",
    title: "Гейт сборки",
    status: "read",
    readAt: new Date(Date.now() - 30_000).toISOString(),
  }),
  notification("00000000-0000-4000-8000-000000000104", {
    kind: "runner_offline",
    title: "build-box",
    status: "read",
    project: null,
    intentId: null,
    readAt: new Date(Date.now() - 20_000).toISOString(),
  }),
  notification("00000000-0000-4000-8000-000000000105", {
    kind: "escalation",
    title: "Принять релиз",
    status: "read",
    readAt: new Date(Date.now() - 10_000).toISOString(),
  }),
]

const requestsTo = (
  fetchMock: ReturnType<typeof installApiMock>,
  method: string,
  path: string,
) =>
  fetchMock.mock.calls.filter(([request]) => {
    const url = new URL(request.url, "http://localhost")
    return request.method.toUpperCase() === method && url.pathname === path
  })

const contextRoutes = { "GET /api/me/context": () => jsonResponse(meContext) }

describe("NotificationBell", () => {
  it("counts the unseen notifications of the active workspace", async () => {
    await i18n.changeLanguage("ru")
    const fetchMock = installApiMock({
      ...contextRoutes,
      "GET /api/notifications/unread-count": () => jsonResponse({ count: 3 }),
      "GET /api/notifications": () => jsonResponse({ items: rows, nextCursor: null, unreadCount: 3 }),
    })
    await renderMiniRouter("/work", () => <NotificationBell />, SHELL_ROUTES)

    const trigger = await screen.findByRole("button", { name: "Уведомления, 3 новых" })
    const badge = trigger.querySelector(".p-topbar__bell-badge")
    expect(badge?.textContent).toBe("3")

    await waitFor(() => {
      const scoped = requestsTo(fetchMock, "GET", "/api/notifications/unread-count").filter(
        ([request]) =>
          new URL(request.url, "http://localhost").searchParams.get("workspace") === "platform",
      )
      expect(scoped).toHaveLength(1)
    })
  })

  it("hides the badge when the count is zero", async () => {
    await i18n.changeLanguage("ru")
    installApiMock({
      ...contextRoutes,
      "GET /api/notifications/unread-count": () => jsonResponse({ count: 0 }),
    })
    await renderMiniRouter("/work", () => <NotificationBell />, SHELL_ROUTES)

    const trigger = await screen.findByRole("button", { name: "Уведомления" })
    await waitFor(() => {
      expect(trigger.querySelector(".p-topbar__bell-badge")).toBeNull()
    })
  })

  it("shows the badge, the five-row popover and returns focus", async () => {
    await i18n.changeLanguage("ru")
    const fetchMock = installApiMock({
      ...contextRoutes,
      "GET /api/notifications/unread-count": () => jsonResponse({ count: 120 }),
      "GET /api/notifications": () =>
        jsonResponse({ items: rows, nextCursor: null, unreadCount: 120 }),
    })
    const user = userEvent.setup()
    await renderMiniRouter("/work", () => <NotificationBell />, SHELL_ROUTES)

    const trigger = await screen.findByRole("button", { name: "Уведомления, 99+ новых" })
    expect(trigger).toHaveClass("p-topbar__bell")
    expect(trigger).toHaveAttribute("aria-expanded", "false")
    expect(within(trigger).getByText("99+")).toBeInTheDocument()
    expect(requestsTo(fetchMock, "GET", "/api/notifications")).toHaveLength(0)

    await user.click(trigger)

    const popover = await waitFor(() => {
      const element = document.querySelector(".p-notification-popover")
      if (element === null) throw new Error("expected the notification popover")
      return element as HTMLElement
    })
    expect(trigger).toHaveAttribute("aria-expanded", "true")

    const listRequests = requestsTo(fetchMock, "GET", "/api/notifications")
    expect(listRequests).toHaveLength(1)
    const listRequest = listRequests[0]
    if (listRequest === undefined) throw new Error("expected a notification list request")
    const requestUrl = new URL(listRequest[0].url, "http://localhost")
    expect(requestUrl.searchParams.get("unread")).toBe("true")
    expect(requestUrl.searchParams.get("limit")).toBe("5")
    expect(requestUrl.searchParams.get("workspace")).toBe("platform")

    const renderedRows = document.querySelectorAll(".p-notification-row")
    expect(renderedRows).toHaveLength(5)
    expect(renderedRows[0]?.getAttribute("data-status")).toBe("unread")
    expect(renderedRows[1]?.getAttribute("data-status")).toBe("unread")
    expect(renderedRows[2]?.getAttribute("data-status")).toBe("read")

    expect(within(popover).getByText("Отметить всё прочитанным")).toBeInTheDocument()
    expect(within(popover).getByText("Все уведомления →")).toBeInTheDocument()

    const stylesheet = readFileSync(
      resolve(process.cwd(), "src/styles/notifications.css"),
      "utf8",
    )
    expect(stylesheet).toMatch(/\.p-notification-popover\s*\{[^}]*width:\s*360px/)

    await user.keyboard("{Escape}")

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull()
    })
    expect(trigger).toHaveAttribute("aria-expanded", "false")
    expect(trigger).toHaveFocus()
  })
})
