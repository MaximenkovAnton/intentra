import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { beforeEach, describe, expect, it } from "vitest"
import type { ActiveNotificationItem } from "@intentra/contracts"
import { i18n } from "../../i18n"
import { installApiMock, jsonResponse } from "../../test/apiMock"
import { meContext } from "../../test/fixtures"
import { renderMiniRouter, SHELL_ROUTES } from "../../test/miniRouter"
import { NotificationBell } from "./NotificationBell"

const intentId = "00000000-0000-4000-8000-000000000101"
const questionId = "00000000-0000-4000-8000-000000000201"
const runnerId = "00000000-0000-4000-8000-000000000301"
const firstNotificationId = "00000000-0000-4000-8000-000000000401"
const secondNotificationId = "00000000-0000-4000-8000-000000000402"
const thirdNotificationId = "00000000-0000-4000-8000-000000000403"
const generatedAt = "2026-12-12T09:30:00.000Z"

const activeItem = (
  overrides: Partial<ActiveNotificationItem> = {},
): ActiveNotificationItem => ({
  id: `intent:${intentId}`,
  kind: "escalation",
  title: "Alpha rollout",
  intentId,
  questionId,
  questionCount: 2,
  taskId: null,
  runnerId: null,
  projectKeys: ["alpha"],
  createdAt: "2026-12-12T09:00:00.000Z",
  ageMs: 120_000,
  notificationIds: [firstNotificationId, secondNotificationId],
  ...overrides,
})

const activeList = (items: ReadonlyArray<ActiveNotificationItem>) => ({
  items,
  total: items.length,
  generatedAt,
})

const readAck = (id: string) => ({
  id,
  status: "read",
  readAt: "2026-12-12T09:05:00.000Z",
  unreadCount: 1,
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

const contextRoutes = { "GET /api/me/context": () => jsonResponse(meContext) }
const activePath = "/api/workspaces/platform/notifications/active"

describe("NotificationBell", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("ru")
  })

  it("counts the grouped items of the active workspace", async () => {
    const fetchMock = installApiMock({
      ...contextRoutes,
      [`GET ${activePath}`]: () =>
        jsonResponse(
          activeList([
            activeItem(),
            activeItem({ id: `runner:${runnerId}`, kind: "runner_offline", runnerId }),
            activeItem({
              id: `intent:${intentId}:second`,
              kind: "gate_failed",
              title: "Гейт сборки",
            }),
          ]),
        ),
    })
    await renderMiniRouter("/work", () => <NotificationBell />, SHELL_ROUTES)

    const trigger = await screen.findByRole("button", { name: "Уведомления, 3 новых" })
    expect(trigger.querySelector(".p-count-badge")?.textContent).toBe("3")

    await waitFor(() => {
      expect(requestsTo(fetchMock, "GET", activePath)).toHaveLength(1)
    })
  })

  it("uses the overflow label when the badge shows 99+", async () => {
    installApiMock({
      ...contextRoutes,
      [`GET ${activePath}`]: () =>
        jsonResponse({ items: [activeItem()], total: 120, generatedAt }),
    })
    await renderMiniRouter("/work", () => <NotificationBell />, SHELL_ROUTES)

    const trigger = await screen.findByRole("button", {
      name: "Уведомления, 99+ новых",
    })
    expect(trigger.querySelector(".p-count-badge")?.textContent).toBe("99+")
  })

  it("hides the badge when no group is active", async () => {
    installApiMock({
      ...contextRoutes,
      [`GET ${activePath}`]: () => jsonResponse(activeList([])),
    })
    await renderMiniRouter("/work", () => <NotificationBell />, SHELL_ROUTES)

    const trigger = await screen.findByRole("button", { name: "Уведомления" })
    await waitFor(() => {
      expect(trigger.querySelector(".p-count-badge")).toBeNull()
    })
  })

  it("shows the empty state when no group is active", async () => {
    installApiMock({
      ...contextRoutes,
      [`GET ${activePath}`]: () => jsonResponse(activeList([])),
    })
    const user = userEvent.setup()
    await renderMiniRouter("/work", () => <NotificationBell />, SHELL_ROUTES)

    await user.click(await screen.findByRole("button", { name: "Уведомления" }))

    const popover = await waitFor(() => {
      const element = document.querySelector(".p-notification-popover")
      if (element === null) throw new Error("expected the notification popover")
      return element as HTMLElement
    })
    expect(within(popover).getByText("Новых уведомлений нет…")).toBeInTheDocument()
    expect(popover.querySelectorAll(".p-notification-row")).toHaveLength(0)
  })

  it("renders grouped rows and returns focus after Escape", async () => {
    installApiMock({
      ...contextRoutes,
      [`GET ${activePath}`]: () =>
        jsonResponse(
          activeList([
            activeItem({ projectKeys: ["alpha", "beta"] }),
            activeItem({
              id: `runner:${runnerId}`,
              kind: "runner_offline",
              title: "build-box",
              intentId: null,
              questionId: null,
              questionCount: 0,
              runnerId,
              projectKeys: ["alpha"],
              notificationIds: [thirdNotificationId],
            }),
          ]),
        ),
    })
    const user = userEvent.setup()
    await renderMiniRouter("/work", () => <NotificationBell />, SHELL_ROUTES)

    const trigger = await screen.findByRole("button", { name: "Уведомления, 2 новых" })
    expect(trigger).toHaveClass("p-topbar__bell")
    expect(within(trigger).getByText("2")).toBeInTheDocument()
    expect(trigger).toHaveAttribute("aria-expanded", "false")

    await user.click(trigger)

    const popover = await waitFor(() => {
      const element = document.querySelector(".p-notification-popover")
      if (element === null) throw new Error("expected the notification popover")
      return element as HTMLElement
    })
    expect(trigger).toHaveAttribute("aria-expanded", "true")

    const rows = popover.querySelectorAll(".p-notification-row")
    expect(rows).toHaveLength(2)
    expect(rows[0]).toHaveAttribute("href", `/intents/${intentId}?q=${questionId}`)
    expect(rows[1]).toHaveAttribute("href", `/runners?runner=${runnerId}`)
    expect(within(popover).getByText("2 вопроса")).toBeInTheDocument()
    expect(within(popover).getByText("Вопрос")).toBeInTheDocument()
    expect(within(popover).getByText("Раннер офлайн")).toBeInTheDocument()
    expect(within(popover).getByText("Платформа · alpha, beta")).toBeInTheDocument()
    expect(within(popover).getByText("Отметить всё прочитанным")).toBeInTheDocument()
    expect(within(popover).getByRole("link", { name: /Все/ })).toHaveAttribute(
      "href",
      "/notifications",
    )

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

  it("marks every id of the opened group read and closes the popover", async () => {
    const fetchMock = installApiMock({
      ...contextRoutes,
      [`GET ${activePath}`]: () => jsonResponse(activeList([activeItem()])),
      [`PATCH /api/notifications/${firstNotificationId}/read`]: () =>
        jsonResponse(readAck(firstNotificationId)),
      [`PATCH /api/notifications/${secondNotificationId}/read`]: () =>
        jsonResponse(readAck(secondNotificationId)),
    })
    const user = userEvent.setup()
    await renderMiniRouter("/work", () => <NotificationBell />, SHELL_ROUTES)

    await user.click(await screen.findByRole("button", { name: "Уведомления, 1 новое" }))
    const popover = await waitFor(() => {
      const element = document.querySelector(".p-notification-popover")
      if (element === null) throw new Error("expected the notification popover")
      return element as HTMLElement
    })

    const preventNavigation = (event: MouseEvent) => {
      event.preventDefault()
    }
    document.addEventListener("click", preventNavigation, true)
    try {
      await user.click(within(popover).getByText("Alpha rollout"))
    } finally {
      document.removeEventListener("click", preventNavigation, true)
    }

    await waitFor(() => {
      expect(
        requestsTo(fetchMock, "PATCH", `/api/notifications/${firstNotificationId}/read`),
      ).toHaveLength(1)
      expect(
        requestsTo(fetchMock, "PATCH", `/api/notifications/${secondNotificationId}/read`),
      ).toHaveLength(1)
    })
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull()
    })
  })
})
