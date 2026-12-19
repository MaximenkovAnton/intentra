import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { beforeEach, describe, expect, it, vi } from "vitest"
import type { ActiveNotificationItem } from "@intentra/contracts"
import { i18n } from "../../i18n"
import { installApiMock, jsonResponse } from "../../test/apiMock"
import { renderWithProviders } from "../../test/render"
import { ActiveNotificationRow } from "./ActiveNotificationRow"

const intentId = "00000000-0000-4000-8000-000000000101"
const questionId = "00000000-0000-4000-8000-000000000201"
const runnerId = "00000000-0000-4000-8000-000000000301"
const firstNotificationId = "00000000-0000-4000-8000-000000000401"
const secondNotificationId = "00000000-0000-4000-8000-000000000402"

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

const readAck = (id: string) => ({
  id,
  status: "read",
  readAt: "2026-12-12T09:05:00.000Z",
  unreadCount: 1,
})

const rowLink = (title: string): HTMLAnchorElement => {
  const link = screen.getByText(title).closest("a")
  if (link === null) throw new Error(`no anchor row around ${title}`)
  return link as HTMLAnchorElement
}

const requestsTo = (
  fetchMock: ReturnType<typeof installApiMock>,
  method: string,
  path: string,
) =>
  fetchMock.mock.calls.filter(([request]) => {
    const url = new URL(request.url, "http://localhost")
    return request.method.toUpperCase() === method && url.pathname === path
  })

describe("ActiveNotificationRow", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("ru")
  })

  it("renders one grouped item with its kind, projects, age and question count", () => {
    renderWithProviders(<ActiveNotificationRow item={activeItem()} />)

    const link = rowLink("Alpha rollout")
    expect(link).toHaveAttribute("href", `/intents/${intentId}?q=${questionId}`)
    expect(link).toHaveAttribute("data-kind", "escalation")
    expect(link.querySelector(".p-notification-row__kind-icon--escalation")).not.toBeNull()
    expect(within(link).getByText("Вопрос")).toBeInTheDocument()
    expect(within(link).getByText("alpha")).toBeInTheDocument()
    expect(within(link).getByText("2 мин. назад")).toBeInTheDocument()
    expect(within(link).getByText("2 вопроса")).toBeInTheDocument()
    const time = link.querySelector("time")
    expect(time).toHaveAttribute("dateTime", "2026-12-12T09:00:00.000Z")
    expect(time?.getAttribute("title")).not.toBe("")
  })

  it.each([
    { count: 1, text: "1 вопрос" },
    { count: 2, text: "2 вопроса" },
    { count: 5, text: "5 вопросов" },
  ])("pluralises $count open questions as $text", ({ count, text }) => {
    renderWithProviders(
      <ActiveNotificationRow item={activeItem({ questionCount: count })} />,
    )

    expect(within(rowLink("Alpha rollout")).getByText(text)).toBeInTheDocument()
  })

  it("hides the question count when the group has no open questions", () => {
    renderWithProviders(
      <ActiveNotificationRow
        item={activeItem({
          kind: "acceptance",
          questionId: null,
          questionCount: 0,
        })}
      />,
    )

    const link = rowLink("Alpha rollout")
    expect(link).toHaveAttribute("href", `/intents/${intentId}?panel=acceptance`)
    expect(link.querySelector(".p-notification-row__questions")).toBeNull()
  })

  it("opens the runner row for an offline runner group", () => {
    renderWithProviders(
      <ActiveNotificationRow
        item={activeItem({
          id: `runner:${runnerId}`,
          kind: "runner_offline",
          title: "build-box",
          intentId: null,
          questionId: null,
          questionCount: 0,
          runnerId,
          projectKeys: ["alpha", "beta"],
        })}
      />,
    )

    const link = rowLink("build-box")
    expect(link).toHaveAttribute("href", `/runners?runner=${runnerId}`)
    expect(within(link).getByText("alpha, beta")).toBeInTheDocument()
    expect(within(link).getByText("Раннер офлайн")).toBeInTheDocument()
  })

  it("marks every grouped notification id read and notifies the shell", async () => {
    const fetchMock = installApiMock({
      [`PATCH /api/notifications/${firstNotificationId}/read`]: () =>
        jsonResponse(readAck(firstNotificationId)),
      [`PATCH /api/notifications/${secondNotificationId}/read`]: () =>
        jsonResponse(readAck(secondNotificationId)),
    })
    const onActivate = vi.fn()
    const user = userEvent.setup()
    renderWithProviders(<ActiveNotificationRow item={activeItem()} onActivate={onActivate} />)
    const preventNavigation = (event: MouseEvent) => {
      event.preventDefault()
    }
    document.addEventListener("click", preventNavigation, true)
    try {
      await user.click(rowLink("Alpha rollout"))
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
    expect(onActivate).toHaveBeenCalledTimes(1)
  })
})
