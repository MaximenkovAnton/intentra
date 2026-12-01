import { fireEvent, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"
import { i18n } from "../i18n"
import { installApiMock, jsonResponse } from "../test/apiMock"
import {
  alphaContextProject,
  betaContextProject,
  intentSummaryList,
  meContext,
  member,
  project,
} from "../test/fixtures"
import { renderApp } from "../test/render"

const requestsTo = (
  fetchMock: ReturnType<typeof installApiMock>,
  method: string,
  path: string,
) =>
  fetchMock.mock.calls.filter(([request]) => {
    const url = new URL(request.url, "http://localhost")
    return request.method.toUpperCase() === method && url.pathname === path
  })

const baseRoutes = {
  "GET /api/auth/me": () => jsonResponse(meContext.user),
  "GET /api/me/context": () => jsonResponse(meContext),
  "GET /api/projects/alpha": () => jsonResponse(project),
}

const editorRoutes = {
  ...baseRoutes,
  "GET /api/me/context": () =>
    jsonResponse({
      ...meContext,
      projects: [{ ...alphaContextProject, role: "editor" }, betaContextProject],
    }),
}

describe("ProjectWorkspace", () => {
  it("renders the overview from the read models", async () => {
    await i18n.changeLanguage("ru")
    const fetchMock = installApiMock({
      ...baseRoutes,
      "GET /api/intents": () => jsonResponse(intentSummaryList),
    })
    renderApp("/projects/alpha")

    expect(
      await screen.findByRole("heading", { level: 2, name: "Обзор проекта" }),
    ).toBeInTheDocument()
    expect(screen.getByRole("heading", { level: 1, name: "Alpha" })).toBeInTheDocument()
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1)
    expect(
      screen.getByText("Участники: 2 · Интенты: 1 · Раннеры: 3"),
    ).toBeInTheDocument()
    expect(await screen.findByRole("link", { name: "Хранить интенты" })).toHaveAttribute(
      "href",
      "/intents/00000000-0000-4000-8000-000000000003",
    )

    const intentCalls = requestsTo(fetchMock, "GET", "/api/intents")
    expect(intentCalls).toHaveLength(1)
    const url = new URL(intentCalls[0]![0].url, "http://localhost")
    expect(url.searchParams.get("project")).toBe("alpha")
    expect(url.searchParams.get("limit")).toBe("5")
    expect(requestsTo(fetchMock, "GET", "/api/projects/alpha/intents")).toHaveLength(0)
  })

  it("lists members and adds one as owner", async () => {
    await i18n.changeLanguage("ru")
    let postBody: unknown = null
    const fetchMock = installApiMock({
      ...baseRoutes,
      "GET /api/projects/alpha/members": () =>
        jsonResponse({ items: [member("owner")], nextCursor: null }),
      "POST /api/projects/alpha/members": async (request) => {
        postBody = await request.json()
        return jsonResponse(
          { ...member("editor"), email: "bob@example.com", name: "Bob" },
          201,
        )
      },
    })
    const user = userEvent.setup()
    renderApp("/projects/alpha/members")

    expect(
      await screen.findByRole("heading", { level: 2, name: "Участники" }),
    ).toBeInTheDocument()
    const main = screen.getByRole("main")
    expect(await within(main).findByText("Ada Lovelace")).toBeInTheDocument()

    await user.type(within(main).getByLabelText("Email участника"), "bob@example.com")
    await user.click(within(main).getByRole("button", { name: /Роль/ }))
    await user.click(screen.getByRole("option", { name: "Редактор" }))
    await user.click(within(main).getByRole("button", { name: "Добавить участника" }))

    await waitFor(() => {
      expect(postBody).toEqual({ email: "bob@example.com", role: "editor" })
    })
    expect(requestsTo(fetchMock, "POST", "/api/projects/alpha/members")).toHaveLength(1)
  })

  it("saves settings as owner", async () => {
    await i18n.changeLanguage("ru")
    let patchBody: unknown = null
    const fetchMock = installApiMock({
      ...baseRoutes,
      "PATCH /api/projects/alpha": async (request) => {
        patchBody = await request.json()
        return jsonResponse({ ...project, name: "Alpha Two" })
      },
    })
    const user = userEvent.setup()
    renderApp("/projects/alpha/settings")

    expect(
      await screen.findByRole("heading", { level: 2, name: "Настройки проекта" }),
    ).toBeInTheDocument()
    const nameInput = await screen.findByLabelText("Название")
    expect(nameInput).toHaveValue("Alpha")
    await user.clear(nameInput)
    await user.type(nameInput, "Alpha Two")
    await user.click(screen.getByRole("button", { name: "Сохранить" }))

    await waitFor(() => {
      expect(patchBody).toEqual({
        name: "Alpha Two",
        description: null,
        repoUrl: null,
        defaultBranch: "main",
      })
    })
    expect(requestsTo(fetchMock, "PATCH", "/api/projects/alpha")).toHaveLength(1)
    expect(await screen.findByText("Изменения сохранены.")).toBeInTheDocument()
  })

  it("renders settings read-only for an editor", async () => {
    await i18n.changeLanguage("ru")
    installApiMock(editorRoutes)
    renderApp("/projects/alpha/settings")

    expect(
      await screen.findByRole("heading", { level: 2, name: "Настройки проекта" }),
    ).toBeInTheDocument()
    expect(
      await screen.findByText("Менять настройки проекта может только владелец."),
    ).toBeInTheDocument()
    const main = screen.getByRole("main")
    expect(within(main).getByText("URL репозитория")).toBeInTheDocument()
    expect(within(main).getByText("main")).toBeInTheDocument()
    expect(within(main).queryAllByRole("button", { name: "Сохранить" })).toHaveLength(0)
    expect(screen.queryByRole("textbox", { name: "Название" })).not.toBeInTheDocument()
  })

  it("shows the members skeleton while the section loads", async () => {
    await i18n.changeLanguage("ru")
    installApiMock({
      ...baseRoutes,
      "GET /api/projects/alpha/members": () => new Promise<Response>(() => undefined),
    })
    const view = renderApp("/projects/alpha/members")

    await waitFor(() => {
      expect(view.container.querySelectorAll(".p-skeleton").length).toBeGreaterThanOrEqual(1)
    })
  })

  it("shows the members error and retries the section", async () => {
    await i18n.changeLanguage("ru")
    let attempts = 0
    const fetchMock = installApiMock({
      ...baseRoutes,
      "GET /api/projects/alpha/members": () => {
        attempts += 1
        return attempts === 1
          ? jsonResponse({ code: "INTERNAL", message: "boom" }, 500)
          : jsonResponse({ items: [member("owner")], nextCursor: null })
      },
    })
    const user = userEvent.setup()
    renderApp("/projects/alpha/members")

    const alert = await screen.findByRole("alert")
    await user.click(within(alert).getByRole("button", { name: "Повторить" }))

    expect(await screen.findByText("Ada Lovelace")).toBeInTheDocument()
    expect(requestsTo(fetchMock, "GET", "/api/projects/alpha/members")).toHaveLength(2)
  })

  it("shows the members empty state", async () => {
    await i18n.changeLanguage("ru")
    installApiMock({
      ...baseRoutes,
      "GET /api/projects/alpha/members": () => jsonResponse({ items: [], nextCursor: null }),
    })
    renderApp("/projects/alpha/members")

    expect(await screen.findByText("У проекта пока нет участников.")).toBeInTheDocument()
  })

  it("refetches the members section from the refresh action", async () => {
    await i18n.changeLanguage("ru")
    const fetchMock = installApiMock({
      ...baseRoutes,
      "GET /api/projects/alpha/members": () =>
        jsonResponse({ items: [member("owner")], nextCursor: null }),
    })
    const user = userEvent.setup()
    renderApp("/projects/alpha/members")

    expect(await screen.findByText("Ada Lovelace")).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "Обновить" }))

    await waitFor(() => {
      expect(requestsTo(fetchMock, "GET", "/api/projects/alpha/members")).toHaveLength(2)
    })
  })

  it("translates the members table headers", async () => {
    await i18n.changeLanguage("en")
    installApiMock({
      ...baseRoutes,
      "GET /api/projects/alpha/members": () =>
        jsonResponse({ items: [member("owner")], nextCursor: null }),
    })
    renderApp("/projects/alpha/members")

    const table = await screen.findByRole("table", { name: "Members" })
    expect(
      within(table).getAllByRole("columnheader").map((header) => header.textContent),
    ).toEqual(["Name", "Email", "Role", "Remove"])
  })

  it("shows the offline banner on a project tab", async () => {
    await i18n.changeLanguage("ru")
    installApiMock({
      ...baseRoutes,
      "GET /api/projects/alpha/members": () =>
        jsonResponse({ items: [member("owner")], nextCursor: null }),
    })
    renderApp("/projects/alpha/members")

    expect(await screen.findByText("Ada Lovelace")).toBeInTheDocument()
    fireEvent(window, new Event("offline"))

    await waitFor(() => {
      expect(document.querySelector(".p-banner--danger")).toHaveTextContent(
        "Нет связи. Показаны последние загруженные данные.",
      )
    })
    fireEvent(window, new Event("online"))
  })

  it("does not link a non-http repository url", async () => {
    await i18n.changeLanguage("ru")
    installApiMock({
      ...baseRoutes,
      "GET /api/projects/alpha": () =>
        jsonResponse({ ...project, repoUrl: "javascript:alert(1)" }),
      "GET /api/intents": () => jsonResponse(intentSummaryList),
    })
    renderApp("/projects/alpha")

    expect(
      await screen.findByRole("heading", { level: 2, name: "Обзор проекта" }),
    ).toBeInTheDocument()
    expect(screen.queryByRole("link", { name: "javascript:alert(1)" })).toBeNull()
    expect(screen.getAllByText("Нет данных").length).toBeGreaterThanOrEqual(1)
  })

  it("shows the membership role for an instance admin instead of the admin role", async () => {
    await i18n.changeLanguage("ru")
    installApiMock({
      ...baseRoutes,
      "GET /api/auth/me": () => jsonResponse({ ...meContext.user, isAdmin: true }),
      "GET /api/me/context": () =>
        jsonResponse({ ...meContext, user: { ...meContext.user, isAdmin: true } }),
      "GET /api/intents": () => jsonResponse(intentSummaryList),
    })
    renderApp("/projects/alpha")

    expect(await screen.findByRole("heading", { level: 1, name: "Alpha" })).toBeInTheDocument()
    expect(screen.getAllByText("Владелец").length).toBeGreaterThan(0)
    expect(screen.queryByText("Администратор")).toBeNull()
  })

  it("shows no access instead of a retry banner on a 403 project", async () => {
    await i18n.changeLanguage("ru")
    installApiMock({
      ...baseRoutes,
      "GET /api/projects/alpha": () =>
        jsonResponse({ code: "FORBIDDEN", message: "Forbidden" }, 403),
    })
    const view = renderApp("/projects/alpha")

    expect(await screen.findByText("Нет доступа к проекту")).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "К проектам" })).toHaveAttribute(
      "href",
      "/projects",
    )
    expect(screen.queryByRole("button", { name: "Повторить" })).toBeNull()

    view.unmount()
    installApiMock({
      ...baseRoutes,
      "GET /api/projects/alpha": () => jsonResponse({ code: "INTERNAL", message: "boom" }, 500),
    })
    renderApp("/projects/alpha")

    expect(await screen.findByRole("button", { name: "Повторить" })).toBeInTheDocument()
  })
})
