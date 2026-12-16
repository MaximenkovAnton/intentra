import { fireEvent, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"
import { i18n } from "../i18n"
import { installApiMock, jsonResponse } from "../test/apiMock"
import { meContext, platformWorkspace, project } from "../test/fixtures"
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

const baseRoutes = () => ({
  "GET /api/auth/me": () => jsonResponse(meContext.user),
  "GET /api/me/context": () => jsonResponse(meContext),
  "GET /api/projects": () =>
    jsonResponse({
      items: [{ ...project, repoUrl: "https://github.com/acme/alpha" }],
      nextCursor: null,
    }),
})

describe("ProjectsPage", () => {
  it("lists projects with repository fields, role, last activity and read-model health", async () => {
    await i18n.changeLanguage("ru")
    const fetchMock = installApiMock(baseRoutes())
    renderApp("/projects")

    expect(
      await screen.findByRole("heading", { level: 1, name: "Проекты" }),
    ).toBeInTheDocument()
    const main = screen.getByRole("main")
    expect(await within(main).findByText("Пространство «Платформа»")).toBeInTheDocument()
    expect(within(main).getByText("Репозитории пространства и их раннеры.")).toBeInTheDocument()
    const row = (await within(main).findByText("Alpha")).closest("tr")
    if (row === null) throw new Error("the project row is absent")
    expect(within(row).getByText("acme/alpha")).toBeInTheDocument()
    expect(within(row).getByText("alpha")).toHaveClass("p-badge")
    expect(within(row).getByText("main")).toBeInTheDocument()
    expect(within(row).getByText("3 раннера")).toBeInTheDocument()
    expect(within(row).getByText("Владелец")).toBeInTheDocument()
    expect(within(row).getByText("Идёт сборка")).toBeInTheDocument()
    expect(row.querySelector("time")).toHaveAttribute("datetime", project.lastActivityAt)
    expect(within(row).getByRole("link", { name: "Alpha" })).toHaveAttribute(
      "href",
      "/projects/alpha",
    )
    expect(within(main).getByLabelText("Поиск проектов")).toHaveAttribute("data-surface-search")
    expect(requestsTo(fetchMock, "GET", "/api/me/context")).toHaveLength(1)
    expect(requestsTo(fetchMock, "GET", "/api/projects")).toHaveLength(1)
    expect(requestsTo(fetchMock, "GET", "/api/runners")).toHaveLength(0)
  })

  it("strips scheme, host and .git from repoUrl and falls back to the missing label", async () => {
    await i18n.changeLanguage("ru")
    const beta = {
      ...project,
      id: "00000000-0000-4000-8000-000000000012",
      key: "beta",
      name: "Beta",
      repoUrl: null,
    }
    installApiMock({
      ...baseRoutes(),
      "GET /api/projects": () =>
        jsonResponse({
          items: [{ ...project, repoUrl: "https://github.com/acme/alpha.git" }, beta],
          nextCursor: null,
        }),
    })
    renderApp("/projects")

    await screen.findByRole("heading", { level: 1, name: "Проекты" })
    const main = screen.getByRole("main")
    const alphaRow = (await within(main).findByText("Alpha")).closest("tr")
    if (alphaRow === null) throw new Error("the Alpha row is absent")
    expect(within(alphaRow).getByText("acme/alpha")).toBeInTheDocument()
    expect(within(alphaRow).getByText("alpha")).toHaveClass("p-badge")
    const betaRow = within(main).getByText("Beta").closest("tr")
    if (betaRow === null) throw new Error("the Beta row is absent")
    expect(within(betaRow).getByText("Не указан")).toBeInTheDocument()
    expect(within(betaRow).getByText("beta")).toHaveClass("p-badge")
  })

  it("re-reads the project list from the refresh action", async () => {
    await i18n.changeLanguage("ru")
    const fetchMock = installApiMock(baseRoutes())
    const user = userEvent.setup()
    renderApp("/projects")

    await screen.findByRole("heading", { level: 1, name: "Проекты" })
    expect(await within(screen.getByRole("main")).findByText("Alpha")).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "Обновить" }))

    await waitFor(() => {
      expect(requestsTo(fetchMock, "GET", "/api/me/context")).toHaveLength(2)
      expect(requestsTo(fetchMock, "GET", "/api/projects")).toHaveLength(2)
      expect(requestsTo(fetchMock, "GET", "/api/runners")).toHaveLength(0)
    })
  })

  it("creates a project, opens it and offers the runner path", async () => {
    await i18n.changeLanguage("ru")
    let postBody: unknown = null
    const beta = {
      ...project,
      id: "00000000-0000-4000-8000-000000000012",
      key: "beta",
      name: "Beta",
    }
    const fetchMock = installApiMock({
      ...baseRoutes(),
      "POST /api/projects": async (request) => {
        postBody = await request.json()
        return jsonResponse(beta, 201)
      },
      "GET /api/projects/beta": () => jsonResponse(beta),
      "GET /api/projects/beta/runners": () => jsonResponse({ items: [], nextCursor: null }),
      "GET /api/intents": () => jsonResponse({ items: [], nextCursor: null }),
    })
    const user = userEvent.setup()
    const view = renderApp("/projects")

    await screen.findByRole("heading", { level: 1, name: "Проекты" })
    const create = await screen.findByRole("button", { name: "Создать проект" })
    await user.click(create)

    const dialog = await screen.findByRole("dialog", { name: "Новый проект" })
    expect(
      within(dialog).getByText(/Раннер подключается после создания/),
    ).toBeInTheDocument()
    await user.type(within(dialog).getByLabelText("Название"), "Beta")
    await user.type(within(dialog).getByLabelText("Ключ проекта"), "beta")
    await user.type(
      within(dialog).getByLabelText("URL репозитория"),
      "https://github.com/acme/beta.git",
    )
    const branch = within(dialog).getByLabelText("Основная ветка")
    await user.clear(branch)
    await user.type(branch, "develop")
    await user.click(within(dialog).getByRole("button", { name: "Создать" }))

    await waitFor(() => {
      expect(postBody).toEqual({
        key: "beta",
        name: "Beta",
        repoUrl: "https://github.com/acme/beta.git",
        defaultBranch: "develop",
        workspaceKey: "platform",
      })
    })
    expect(requestsTo(fetchMock, "POST", "/api/projects")).toHaveLength(1)
    await waitFor(() => {
      expect(view.router.state.location.pathname).toBe("/projects/beta")
    })
    expect(
      await screen.findByRole("heading", { level: 1, name: "Beta" }),
    ).toBeInTheDocument()
    expect(await screen.findByText("Нужен раннер проекта beta.")).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Подключить раннер" })).toHaveAttribute(
      "href",
      "/projects/beta/runners",
    )
  })

  it("starts a fresh create sheet after closing it", async () => {
    await i18n.changeLanguage("ru")
    installApiMock(baseRoutes())
    const user = userEvent.setup()
    renderApp("/projects")

    await screen.findByRole("heading", { level: 1, name: "Проекты" })
    const create = await screen.findByRole("button", { name: "Создать проект" })
    await user.click(create)
    const first = await screen.findByRole("dialog", { name: "Новый проект" })
    await user.type(within(first).getByLabelText("Ключ проекта"), "beta")
    await user.click(within(first).getByRole("button", { name: "Отмена" }))

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    })
    await user.click(await screen.findByRole("button", { name: "Создать проект" }))
    const second = await screen.findByRole("dialog", { name: "Новый проект" })
    expect(within(second).getByLabelText("Ключ проекта")).toHaveValue("")
  })

  it("hides the create control from a viewer", async () => {
    await i18n.changeLanguage("ru")
    installApiMock({
      ...baseRoutes(),
      "GET /api/me/context": () =>
        jsonResponse({
          ...meContext,
          activeWorkspace: { ...platformWorkspace, role: "viewer" },
        }),
    })
    renderApp("/projects")

    await screen.findByRole("heading", { level: 1, name: "Проекты" })
    expect(
      await within(screen.getByRole("main")).findByText("Alpha"),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole("button", { name: "Создать проект" }),
    ).not.toBeInTheDocument()
  })

  it("filters projects by runner, open intents and search", async () => {
    await i18n.changeLanguage("ru")
    const terminalOnly = {
      id: "00000000-0000-4000-8000-000000000013",
      key: "gamma",
      name: "Gamma",
      role: "viewer" as const,
      counts: { intents: 2, openIntents: 0, members: 1, runners: 0, openEscalations: 0 },
      lastActivityAt: "2026-01-01T00:00:00.000Z",
      health: {
        state: "missing_runner" as const,
        onlineRunners: 0,
        totalRunners: 0,
        activeJobs: 0,
        failedChecks: 0,
      },
    }
    installApiMock({
      ...baseRoutes(),
      "GET /api/me/context": () =>
        jsonResponse({ ...meContext, projects: [...meContext.projects, terminalOnly] }),
    })
    const user = userEvent.setup()
    renderApp("/projects")

    await screen.findByRole("heading", { level: 1, name: "Проекты" })
    const main = screen.getByRole("main")
    expect(await within(main).findByText("Alpha")).toBeInTheDocument()
    expect(within(main).getByText("Beta")).toBeInTheDocument()
    expect(within(main).getByText("Gamma")).toBeInTheDocument()

    await user.click(within(main).getByRole("button", { name: "Без раннера" }))
    expect(within(main).queryByText("Alpha")).not.toBeInTheDocument()
    expect(within(main).getByText("Beta")).toBeInTheDocument()
    expect(within(main).getByText("Gamma")).toBeInTheDocument()

    await user.click(within(main).getByRole("button", { name: "С раннером" }))
    expect(within(main).getByText("Alpha")).toBeInTheDocument()
    expect(within(main).queryByText("Beta")).not.toBeInTheDocument()
    expect(within(main).queryByText("Gamma")).not.toBeInTheDocument()

    await user.click(within(main).getByRole("button", { name: "Есть открытые интенты" }))
    expect(within(main).getByText("Alpha")).toBeInTheDocument()
    expect(within(main).queryByText("Beta")).not.toBeInTheDocument()
    expect(within(main).queryByText("Gamma")).not.toBeInTheDocument()

    await user.click(within(main).getByRole("button", { name: "Все" }))
    await user.type(within(main).getByLabelText("Поиск проектов"), "beta")
    expect(within(main).getByText("Beta")).toBeInTheDocument()
    expect(within(main).queryByText("Alpha")).not.toBeInTheDocument()

    await user.clear(within(main).getByLabelText("Поиск проектов"))
    await user.type(within(main).getByLabelText("Поиск проектов"), "nothing")
    expect(
      await within(main).findByText("По этому фильтру проектов нет."),
    ).toBeInTheDocument()
  })

  it("shows table skeletons while the context loads", async () => {
    await i18n.changeLanguage("ru")
    installApiMock({
      ...baseRoutes(),
      "GET /api/me/context": () => new Promise<Response>(() => undefined),
    })
    const view = renderApp("/projects")

    await waitFor(() => {
      expect(view.container.querySelectorAll(".p-skeleton").length).toBeGreaterThanOrEqual(3)
    })
    expect(view.container.querySelector(".p-screen__cards[aria-busy='true']")).not.toBeNull()
  })

  it("shows the empty state without projects", async () => {
    await i18n.changeLanguage("ru")
    installApiMock({
      ...baseRoutes(),
      "GET /api/me/context": () => jsonResponse({ ...meContext, projects: [] }),
    })
    renderApp("/projects")

    expect(
      await screen.findByText("В пространстве пока нет проектов. Создайте первый репозиторий."),
    ).toBeInTheDocument()
    expect(
      screen.getAllByRole("button", { name: "Создать проект" }).length,
    ).toBeGreaterThanOrEqual(1)
  })

  it("shows the error banner and retries the context", async () => {
    await i18n.changeLanguage("ru")
    let attempts = 0
    const fetchMock = installApiMock({
      ...baseRoutes(),
      "GET /api/me/context": () => {
        attempts += 1
        return attempts === 1
          ? jsonResponse({ code: "INTERNAL", message: "boom" }, 500)
          : jsonResponse(meContext)
      },
    })
    const user = userEvent.setup()
    renderApp("/projects")

    expect(
      await screen.findByText("Не получилось загрузить. Повторите попытку."),
    ).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "Повторить" }))

    const main = screen.getByRole("main")
    expect(await within(main).findByText("Alpha")).toBeInTheDocument()
    expect(requestsTo(fetchMock, "GET", "/api/me/context").length).toBeGreaterThanOrEqual(2)
  })

  it("shows the offline banner and keeps the refresh action", async () => {
    await i18n.changeLanguage("ru")
    installApiMock(baseRoutes())
    renderApp("/projects")

    await screen.findByRole("heading", { level: 1, name: "Проекты" })
    const main = screen.getByRole("main")
    expect(await within(main).findByText("Alpha")).toBeInTheDocument()
    fireEvent(window, new Event("offline"))

    await waitFor(() => {
      expect(document.querySelector(".p-banner")?.textContent).toBe(
        "Нет связи. Показаны последние загруженные данные.",
      )
    })
    expect(screen.getByRole("button", { name: "Обновить" })).toBeEnabled()
    fireEvent(window, new Event("online"))
  })

  it("keeps the cached projects when a refetch fails", async () => {
    let fail = false
    installApiMock({
      ...baseRoutes(),
      "GET /api/me/context": () =>
        fail ? Promise.reject(new Error("offline")) : jsonResponse(meContext),
    })
    const user = userEvent.setup()
    renderApp("/projects")

    expect(await screen.findByRole("heading", { level: 1, name: "Проекты" })).toBeInTheDocument()
    const main = screen.getByRole("main")
    expect(await within(main).findByText("Alpha")).toBeInTheDocument()
    fail = true
    await user.click(screen.getByRole("button", { name: "Обновить" }))

    expect(
      await screen.findByText("Нет связи. Показаны последние загруженные данные."),
    ).toBeInTheDocument()
    expect(within(main).getByText("Alpha")).toBeInTheDocument()
  })
})
