import { screen, waitFor, within } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import { i18n } from "../i18n"
import { installApiMock, jsonResponse } from "../test/apiMock"
import { meContext, member, project, user } from "../test/fixtures"
import { renderApp } from "../test/render"

describe("ProjectMembersPage", () => {
  it("renders the inherited workspace access list without member mutations", async () => {
    await i18n.changeLanguage("ru")
    const fetchMock = installApiMock({
      "GET /api/auth/me": () => jsonResponse(user),
      "GET /api/me/context": () => jsonResponse(meContext),
      "GET /api/projects/alpha": () => jsonResponse(project),
      "GET /api/projects/alpha/members": () =>
        jsonResponse({ items: [member("owner")], nextCursor: null }),
    })
    renderApp("/projects/alpha/members")

    expect(
      await screen.findByRole("heading", { level: 2, name: "Участники" }),
    ).toBeInTheDocument()
    expect(screen.getByText("Доступ наследуется от пространства.")).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Настройки пространства" })).toHaveAttribute(
      "href",
      "/workspace",
    )
    const main = screen.getByRole("main")
    const name = await within(main).findByText("Ada Lovelace")
    expect(within(main).getByText("ada@example.com")).toBeInTheDocument()
    const row = name.closest("tr")
    expect(row).not.toBeNull()
    if (row !== null) {
      expect(within(row).getByText("Владелец")).toBeInTheDocument()
    }
    expect(screen.queryByRole("button", { name: "Добавить участника" })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Удалить" })).not.toBeInTheDocument()
    await waitFor(() => {
      const calls = fetchMock.mock.calls.map(([request]) => request)
      expect(
        calls.some(
          (request) =>
            request.method === "POST" &&
            new URL(request.url, "http://localhost").pathname === "/api/projects/alpha/members",
        ),
      ).toBe(false)
    })
  })
})
