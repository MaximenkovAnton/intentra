import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"
import { i18n } from "../../i18n"
import { installApiMock, jsonResponse } from "../../test/apiMock"
import {
  acceptanceEvidence,
  intentDetail,
  intentId,
  intentMemory,
  intentMessageList,
  intentOverview,
  meContext,
  specBundle,
  user,
} from "../../test/fixtures"
import { renderApp } from "../../test/render"

const routes = (overrides: Record<string, (request: Request) => Response | Promise<Response>> = {}) => ({
  "GET /api/auth/me": () => jsonResponse(user),
  "GET /api/me/context": () => jsonResponse(meContext),
  [`GET /api/intents/${intentId}`]: () => jsonResponse(intentDetail),
  [`GET /api/intents/${intentId}/overview`]: () => jsonResponse(intentOverview),
  [`GET /api/intents/${intentId}/spec`]: () => jsonResponse(specBundle),
  [`GET /api/intents/${intentId}/evidence`]: () => jsonResponse(acceptanceEvidence),
  [`GET /api/intents/${intentId}/messages`]: () => jsonResponse(intentMessageList),
  [`GET /api/intents/${intentId}/memory`]: () => jsonResponse(intentMemory),
  ...overrides,
})

const storedMessage = {
  id: "00000000-0000-4000-8000-000000000021",
  intentId,
  role: "user",
  body: "Третье сообщение",
  createdAt: "2026-01-01T00:03:00.000Z",
}

const historyOf = async () => {
  const dialog = await screen.findByRole("dialog", { name: "Фронт-офис" })
  return {
    dialog,
    list: await within(dialog).findByRole("list", { name: "История переписки" }),
  }
}

describe("FrontOfficeDrawer", () => {
  it("loads the stored history oldest-first and sends a message", async () => {
    await i18n.changeLanguage("ru")
    let captured: unknown = null
    let resolveSend: (response: Response) => void = () => undefined
    installApiMock(
      routes({
        [`POST /api/intents/${intentId}/messages`]: async (request: Request) => {
          captured = await request.json()
          return new Promise<Response>((resolve) => {
            resolveSend = resolve
          })
        },
      }),
    )
    const userEventApi = userEvent.setup()
    renderApp(`/intents/${intentId}?office=1`)

    const { list } = await historyOf()
    const items = within(list).getAllByRole("listitem")
    expect(items[0]).toHaveTextContent("первое сообщение")
    expect(items[1]).toHaveTextContent("второе сообщение")

    const composer = within(await screen.findByRole("dialog", { name: "Фронт-офис" })).getByLabelText(
      "Сообщение",
    )
    expect(composer).toHaveAttribute("maxlength", "20000")
    expect(screen.getByText("0 / 20000")).toBeInTheDocument()

    await userEventApi.type(composer, "Третье сообщение")
    expect(screen.getByText("16 / 20000")).toBeInTheDocument()
    await userEventApi.click(screen.getByRole("button", { name: "Отправить" }))

    expect(within(list).getByText("Третье сообщение")).toBeInTheDocument()
    resolveSend(jsonResponse(storedMessage))

    await waitFor(() => {
      expect(within(list).getByText("Третье сообщение")).toBeInTheDocument()
      expect(screen.getByText("0 / 20000")).toBeInTheDocument()
    })
    expect(captured).toEqual({ body: "Третье сообщение" })
  })

  it("keeps a failed message with retry and the typed text", async () => {
    await i18n.changeLanguage("ru")
    const bodies: unknown[] = []
    installApiMock(
      routes({
        [`POST /api/intents/${intentId}/messages`]: async (request: Request) => {
          bodies.push(await request.json())
          return bodies.length === 1
            ? jsonResponse({ code: "INTERNAL", message: "boom" }, 500)
            : jsonResponse(storedMessage)
        },
      }),
    )
    const userEventApi = userEvent.setup()
    renderApp(`/intents/${intentId}?office=1`)

    const { list } = await historyOf()
    const composer = within(await screen.findByRole("dialog", { name: "Фронт-офис" })).getByLabelText(
      "Сообщение",
    )
    await userEventApi.type(composer, "Третье сообщение")
    await userEventApi.click(screen.getByRole("button", { name: "Отправить" }))

    expect(await within(list).findByText("не отправлено")).toBeInTheDocument()
    expect(within(list).getByText("Третье сообщение")).toBeInTheDocument()

    await userEventApi.click(within(list).getByRole("button", { name: "Повторить" }))
    await waitFor(() => {
      expect(within(list).queryByText("не отправлено")).toBeNull()
    })
    expect(bodies).toEqual([{ body: "Третье сообщение" }, { body: "Третье сообщение" }])
  })

  it("opens from the office search parameter and closes back to the overview", async () => {
    await i18n.changeLanguage("ru")
    installApiMock(routes())
    const userEventApi = userEvent.setup()
    const view = renderApp(`/intents/${intentId}?office=1`)

    expect(view.router.state.location.search).toEqual({ office: "1" })
    const dialog = await screen.findByRole("dialog", { name: "Фронт-офис" })
    expect(document.querySelector(".p-sheet--side")).not.toBeNull()
    expect(within(dialog).getByText("Хранить интенты и историю.")).toBeInTheDocument()
    expect(await within(dialog).findByRole("list", { name: "История переписки" })).toBeInTheDocument()
    expect(within(dialog).getByText("Какую базу использовать?")).toBeInTheDocument()

    await userEventApi.click(within(dialog).getByRole("button", { name: "Закрыть" }))

    await waitFor(() => {
      expect(view.router.state.location.search).toEqual({})
      expect(screen.queryByRole("dialog", { name: "Фронт-офис" })).toBeNull()
    })
    await waitFor(() => {
      expect(screen.getByRole("link", { name: "Фронт-офис" })).toHaveFocus()
    })
  })
})
