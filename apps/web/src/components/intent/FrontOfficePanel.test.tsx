import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { i18n } from "../../i18n"
import { installApiMock, jsonResponse, requestJson } from "../../test/apiMock"
import type { RouteHandler } from "../../test/apiMock"
import {
  graceUserId,
  intentId,
  intentMessageList,
  meContext,
  user,
} from "../../test/fixtures"
import { renderWithProviders } from "../../test/render"
import { FrontOfficePanel } from "./FrontOfficePanel"

const messagesPath = `/api/intents/${intentId}/messages`

const messageRoutes = (overrides: Record<string, RouteHandler> = {}): Record<string, RouteHandler> => ({
  "GET /api/me/context": () => jsonResponse(meContext),
  [`GET ${messagesPath}`]: () => jsonResponse(intentMessageList),
  ...overrides,
})

describe("FrontOfficePanel", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("ru")
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it("right-aligns own messages without author chrome and keeps other authors labelled", async () => {
    installApiMock(
      messageRoutes({
        [`GET ${messagesPath}`]: () =>
          jsonResponse({
            items: [
              {
                id: "00000000-0000-4000-8000-000000000091",
                intentId,
                role: "user",
                body: "второе сообщение",
                author: { userId: user.id, name: user.name, avatarUrl: user.avatarUrl },
                createdAt: "2026-01-01T00:02:00.000Z",
              },
              {
                id: "00000000-0000-4000-8000-000000000092",
                intentId,
                role: "user",
                body: "ответ коллеги",
                author: { userId: graceUserId, name: "Grace Hopper", avatarUrl: null },
                createdAt: "2026-01-01T00:01:30.000Z",
              },
              {
                id: "00000000-0000-4000-8000-000000000093",
                intentId,
                role: "user",
                body: "сообщение без автора",
                author: null,
                createdAt: "2026-01-01T00:01:15.000Z",
              },
              {
                id: "00000000-0000-4000-8000-000000000094",
                intentId,
                role: "assistant",
                body: "первое сообщение",
                author: null,
                createdAt: "2026-01-01T00:01:00.000Z",
              },
            ],
            nextCursor: null,
          }),
      }),
    )
    renderWithProviders(<FrontOfficePanel intentId={intentId} canWrite />)

    const own = (await screen.findByText("второе сообщение")).closest("li")
    if (own === null) throw new Error("the own message is absent")
    expect(own).toHaveClass("p-intent-message--self")
    expect(within(own).queryByText("это я")).toBeNull()
    expect(within(own).queryByText("Ada Lovelace")).toBeNull()
    expect(own.querySelector(".p-intent-message__author")).toBeNull()
    expect(own.querySelector("time")).toHaveAttribute(
      "datetime",
      "2026-01-01T00:02:00.000Z",
    )

    const assistant = screen.getByText("первое сообщение").closest("li")
    if (assistant === null) throw new Error("the assistant message is absent")
    expect(assistant).not.toHaveClass("p-intent-message--self")
    expect(within(assistant).getByText("Intentra")).toBeInTheDocument()

    const colleague = screen.getByText("ответ коллеги").closest("li")
    if (colleague === null) throw new Error("the colleague message is absent")
    expect(colleague).not.toHaveClass("p-intent-message--self")
    expect(within(colleague).getByText("Grace Hopper")).toBeInTheDocument()
    expect(within(colleague).getByRole("img", { name: "Grace Hopper" })).toBeInTheDocument()

    const unknown = screen.getByText("сообщение без автора").closest("li")
    if (unknown === null) throw new Error("the unknown-author message is absent")
    expect(unknown).not.toHaveClass("p-intent-message--self")
    expect(within(unknown).getByText("Автор не указан")).toBeInTheDocument()
  })

  it("renders an outbox item without an author row", async () => {
    installApiMock(
      messageRoutes({
        [`POST ${messagesPath}`]: () => new Promise<Response>(() => {}),
      }),
    )
    const events = userEvent.setup()
    renderWithProviders(<FrontOfficePanel intentId={intentId} canWrite />)
    await screen.findByText("второе сообщение")

    await events.type(screen.getByLabelText("Сообщение"), "исходящее сообщение")
    await events.click(screen.getByRole("button", { name: "Отправить" }))
    const pending = (await screen.findByText("исходящее сообщение")).closest("li")
    if (pending === null) throw new Error("the outbox message is absent")
    expect(pending).toHaveClass("p-intent-message--self")
    expect(pending.querySelector(".p-intent-message__meta")).toBeNull()
    expect(within(pending).queryByText("Ada Lovelace")).toBeNull()
  })

  it("opens the chat at the newest message in a focusable scroll region", async () => {
    vi.spyOn(Element.prototype, "scrollHeight", "get").mockReturnValue(640)
    installApiMock(messageRoutes())
    renderWithProviders(<FrontOfficePanel intentId={intentId} canWrite />)

    const list = await screen.findByRole("list", { name: "История переписки" })
    expect(list).toHaveAttribute("tabindex", "0")
    expect(list.scrollTop).toBe(640)
  })

  it("scrolls to a newly sent message", async () => {
    const scrollHeight = vi.spyOn(Element.prototype, "scrollHeight", "get").mockReturnValue(640)
    installApiMock(
      messageRoutes({
        [`POST ${messagesPath}`]: async (request: Request) => {
          const input = await requestJson<{ body: string }>(request)
          return jsonResponse(
            {
              id: "00000000-0000-4000-8000-000000000090",
              intentId,
              role: "user",
              body: input.body,
              author: { userId: user.id, name: user.name, avatarUrl: user.avatarUrl },
              createdAt: "2026-01-01T00:03:00.000Z",
            },
            201,
          )
        },
      }),
    )
    const events = userEvent.setup()
    renderWithProviders(<FrontOfficePanel intentId={intentId} canWrite />)

    const list = await screen.findByRole("list", { name: "История переписки" })
    expect(list.scrollTop).toBe(640)
    scrollHeight.mockReturnValue(900)

    await events.type(screen.getByLabelText("Сообщение"), "новое сообщение")
    await events.click(screen.getByRole("button", { name: "Отправить" }))
    await screen.findByText("новое сообщение")
    await waitFor(() => expect(list.scrollTop).toBe(900))
  })

  it("preserves the reading position when an earlier page loads", async () => {
    let resolveOlder: () => void = () => {}
    let olderRequested = false
    installApiMock(
      messageRoutes({
        [`GET ${messagesPath}`]: (request: Request) => {
          const url = new URL(request.url, "http://localhost")
          if (url.searchParams.get("cursor") === "older") {
            return new Promise<Response>((resolve) => {
              olderRequested = true
              resolveOlder = () =>
                resolve(
                  jsonResponse({
                    items: [
                      {
                        id: "00000000-0000-4000-8000-000000000016",
                        intentId,
                        role: "assistant",
                        body: "более раннее сообщение",
                        author: null,
                        createdAt: "2026-01-01T00:00:00.000Z",
                      },
                    ],
                    nextCursor: null,
                  }),
                )
            })
          }
          return jsonResponse({ ...intentMessageList, nextCursor: "older" })
        },
      }),
    )
    const events = userEvent.setup()
    const scrollHeight = vi.spyOn(Element.prototype, "scrollHeight", "get").mockReturnValue(500)
    renderWithProviders(<FrontOfficePanel intentId={intentId} canWrite />)

    const list = await screen.findByRole("list", { name: "История переписки" })
    list.scrollTop = 100
    await events.click(screen.getByRole("button", { name: "Показать более ранние" }))
    await waitFor(() => expect(olderRequested).toBe(true))
    scrollHeight.mockReturnValue(800)
    resolveOlder()

    await screen.findByText("более раннее сообщение")
    await waitFor(() => expect(list.scrollTop).toBe(400))
  })
})
