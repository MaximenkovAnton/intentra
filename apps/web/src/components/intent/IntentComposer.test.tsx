import { QueryClientProvider } from "@tanstack/react-query"
import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { beforeEach, describe, expect, it } from "vitest"
import { i18n } from "../../i18n"
import { installApiMock, jsonResponse } from "../../test/apiMock"
import { createTestQueryClient } from "../../test/render"
import { IntentComposer } from "./IntentComposer"

const intentId = "00000000-0000-4000-8000-000000000101"
const messagesPath = `/api/intents/${intentId}/messages`

const messageOf = (body: string) => ({
  id: "00000000-0000-4000-8000-000000000777",
  intentId,
  role: "user" as const,
  body,
  author: { userId: "00000000-0000-4000-8000-000000000002", name: "Ada Lovelace", avatarUrl: null },
  createdAt: "2026-01-01T00:00:00.000Z",
})

const renderComposer = (canWrite = true) =>
  render(
    <QueryClientProvider client={createTestQueryClient()}>
      <IntentComposer intentId={intentId} canWrite={canWrite} />
    </QueryClientProvider>,
  )

describe("IntentComposer", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("ru")
  })

  it("sends on Enter and Ctrl+Enter and keeps Shift+Enter for a newline", async () => {
    const bodies: unknown[] = []
    installApiMock({
      [`POST ${messagesPath}`]: async (request: Request) => {
        const body = (await request.json()) as { body: string }
        bodies.push(body)
        return jsonResponse(messageOf(body.body))
      },
    })
    const user = userEvent.setup()
    renderComposer()
    const field = screen.getByRole("textbox", { name: "Сообщение" })

    await user.type(field, "Привет")
    await user.keyboard("{Shift>}{Enter}{/Shift}")
    expect(bodies).toHaveLength(0)
    expect(field).toHaveValue("Привет\n")

    await user.keyboard("{Control>}{Enter}{/Control}")
    await waitFor(() => expect(bodies).toHaveLength(1))
    expect(bodies[0]).toEqual({ body: "Привет" })
    await waitFor(() => expect(field).toHaveValue(""))

    await user.type(field, "Второй")
    await user.keyboard("{Enter}")
    await waitFor(() => expect(bodies).toHaveLength(2))
    expect(bodies[1]).toEqual({ body: "Второй" })
  })

  it("keeps the text and offers a retry when the send fails", async () => {
    let attempts = 0
    installApiMock({
      [`POST ${messagesPath}`]: async (request: Request) => {
        attempts += 1
        if (attempts === 1) return jsonResponse({ code: "INTERNAL", message: "boom" }, 500)
        const body = (await request.json()) as { body: string }
        return jsonResponse(messageOf(body.body))
      },
    })
    const user = userEvent.setup()
    renderComposer()
    const field = screen.getByRole("textbox", { name: "Сообщение" })

    await user.type(field, "Текст")
    await user.keyboard("{Enter}")
    expect(await screen.findByText("не отправлено")).toBeInTheDocument()
    expect(field).toHaveValue("Текст")

    await user.click(screen.getByRole("button", { name: "Повторить" }))
    await waitFor(() => expect(attempts).toBe(2))
    await waitFor(() => expect(field).toHaveValue(""))
  })

  it("replaces the composer with the viewer line for a viewer", () => {
    renderComposer(false)
    expect(screen.getByText("Вы наблюдатель: можно смотреть, но не менять.")).toBeInTheDocument()
    expect(screen.queryByRole("textbox")).toBeNull()
  })
})
