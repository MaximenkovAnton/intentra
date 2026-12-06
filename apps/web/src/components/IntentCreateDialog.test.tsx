import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { beforeEach, describe, expect, it } from "vitest"
import { i18n } from "../i18n"
import { installApiMock, jsonResponse } from "../test/apiMock"
import { intentDetail } from "../test/fixtures"
import { renderWithProviders } from "../test/render"
import { IntentCreateDialog } from "./IntentCreateDialog"

const bodies: unknown[] = []

const install = (): void => {
  installApiMock({
    "POST /api/projects/alpha/intents": async (request) => {
      bodies.push(await request.json())
      return jsonResponse(intentDetail.intent, 201)
    },
  })
}

const fill = async (user: ReturnType<typeof userEvent.setup>): Promise<void> => {
  await user.type(screen.getByLabelText("Название"), "Хранить интенты")
  await user.type(screen.getByLabelText("Намерение"), "Нужно хранить интенты.")
}

describe("IntentCreateDialog", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("ru")
    bodies.length = 0
    install()
  })

  it("shows the normal priority by default and sends it", async () => {
    const user = userEvent.setup()
    renderWithProviders(<IntentCreateDialog projectKey="alpha" onClose={() => undefined} />)

    await user.click(screen.getByRole("button", { name: "Приоритет Обычный" }))
    const menu = await screen.findByRole("listbox", { name: "Приоритет" })
    expect(
      within(menu)
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["Низкий", "Обычный", "Высокий", "Срочный"])
    await user.keyboard("{Escape}")
    expect(screen.queryByRole("listbox", { name: "Приоритет" })).toBeNull()

    await fill(user)
    await user.click(screen.getByRole("button", { name: "Создать интент" }))

    await waitFor(() => {
      expect(bodies).toEqual([
        {
          title: "Хранить интенты",
          statement: "Нужно хранить интенты.",
          priority: "normal",
        },
      ])
    })
  })

  it("sends the chosen urgent priority", async () => {
    const user = userEvent.setup()
    renderWithProviders(<IntentCreateDialog projectKey="alpha" onClose={() => undefined} />)

    await user.click(screen.getByRole("button", { name: "Приоритет Обычный" }))
    await user.click(await screen.findByRole("option", { name: "Срочный" }))
    await fill(user)
    await user.click(screen.getByRole("button", { name: "Создать интент" }))

    await waitFor(() => {
      expect(bodies).toEqual([
        {
          title: "Хранить интенты",
          statement: "Нужно хранить интенты.",
          priority: "urgent",
        },
      ])
    })
  })
})
