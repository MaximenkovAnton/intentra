import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"
import { i18n } from "../../i18n"
import { installApiMock, jsonResponse } from "../../test/apiMock"
import { meContext, project } from "../../test/fixtures"
import { renderWithProviders } from "../../test/render"
import { CreateProjectSheet } from "./CreateProjectSheet"

describe("CreateProjectSheet", () => {
  it("sends the active workspace key with the project fields", async () => {
    await i18n.changeLanguage("ru")
    let postBody: unknown = null
    const fetchMock = installApiMock({
      "GET /api/me/context": () => jsonResponse(meContext),
      "POST /api/projects": async (request) => {
        postBody = await request.json()
        return jsonResponse(project, 201)
      },
    })
    const onClose = vi.fn()
    const onCreated = vi.fn()
    const user = userEvent.setup()
    renderWithProviders(
      <CreateProjectSheet open onClose={onClose} onCreated={onCreated} />,
    )

    const dialog = await screen.findByRole("dialog", { name: "Новый проект" })
    await user.type(within(dialog).getByLabelText("Название"), "Beta")
    await user.type(within(dialog).getByLabelText("Ключ проекта"), "beta")
    await user.click(within(dialog).getByRole("button", { name: "Создать" }))

    await waitFor(() => {
      expect(postBody).toEqual({
        key: "beta",
        name: "Beta",
        repoUrl: null,
        defaultBranch: "main",
        workspaceKey: "platform",
      })
    })
    expect(fetchMock).toHaveBeenCalled()
    await waitFor(() => {
      expect(onClose).toHaveBeenCalledTimes(1)
      expect(onCreated).toHaveBeenCalledWith(project)
    })
  })

  it("renders as a side sheet on desktop", async () => {
    await i18n.changeLanguage("ru")
    installApiMock({})
    const media = vi.spyOn(window, "matchMedia").mockImplementation(
      (query: string) =>
        ({
          matches: query === "(min-width: 1200px)",
          media: query,
          onchange: null,
          addListener: () => {},
          removeListener: () => {},
          addEventListener: () => {},
          removeEventListener: () => {},
          dispatchEvent: () => false,
        }) as MediaQueryList,
    )
    try {
      renderWithProviders(<CreateProjectSheet open onClose={vi.fn()} />)
      expect(await screen.findByRole("dialog", { name: "Новый проект" })).toBeInTheDocument()
      await waitFor(() => {
        expect(document.querySelector(".p-sheet--side")).not.toBeNull()
      })
    } finally {
      media.mockRestore()
    }
  })

  it("validates the required fields before sending", async () => {
    await i18n.changeLanguage("ru")
    const fetchMock = installApiMock({
      "GET /api/me/context": () => jsonResponse(meContext),
    })
    const user = userEvent.setup()
    renderWithProviders(<CreateProjectSheet open onClose={vi.fn()} />)

    const dialog = await screen.findByRole("dialog", { name: "Новый проект" })
    await user.click(within(dialog).getByRole("button", { name: "Создать" }))

    expect(within(dialog).getAllByRole("alert")).toHaveLength(2)
    expect(within(dialog).getByText("Укажите название проекта.")).toBeInTheDocument()
    expect(within(dialog).getByText("Укажите ключ проекта.")).toBeInTheDocument()
    expect(
      fetchMock.mock.calls.filter(([request]) => request.method === "POST"),
    ).toHaveLength(0)
  })
})
