import { fireEvent, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"
import { i18n } from "../i18n"
import { installApiMock, jsonResponse } from "../test/apiMock"
import { meContext, project } from "../test/fixtures"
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

describe("ProjectsPage", () => {
  it("lists projects with role and counts from /api/me/context", async () => {
    await i18n.changeLanguage("ru")
    const fetchMock = installApiMock({
      "GET /api/auth/me": () => jsonResponse(meContext.user),
      "GET /api/me/context": () => jsonResponse(meContext),
    })
    renderApp("/projects")

    expect(
      await screen.findByRole("heading", { level: 1, name: "Проекты" }),
    ).toBeInTheDocument()
    const main = screen.getByRole("main")
    expect(await within(main).findByText("Alpha")).toBeInTheDocument()
    expect(within(main).getByText("Владелец")).toBeInTheDocument()
    expect(within(main).getByText("Участники: 2 · Раннеры: 3")).toBeInTheDocument()
    expect(within(main).getByRole("link", { name: "Alpha" })).toHaveAttribute(
      "href",
      "/projects/alpha",
    )
    expect(requestsTo(fetchMock, "GET", "/api/me/context")).toHaveLength(1)
    expect(requestsTo(fetchMock, "GET", "/api/projects")).toHaveLength(0)
  })

  it("re-reads the context from the refresh action", async () => {
    await i18n.changeLanguage("ru")
    const fetchMock = installApiMock({
      "GET /api/auth/me": () => jsonResponse(meContext.user),
      "GET /api/me/context": () => jsonResponse(meContext),
    })
    const user = userEvent.setup()
    renderApp("/projects")

    await screen.findByRole("heading", { level: 1, name: "Проекты" })
    expect(
      await within(screen.getByRole("main")).findByText("Alpha"),
    ).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "Обновить" }))

    await waitFor(() => {
      expect(requestsTo(fetchMock, "GET", "/api/me/context")).toHaveLength(2)
    })
  })

  it("creates a project through the dialog and re-reads the context", async () => {
    await i18n.changeLanguage("ru")
    let postBody: unknown = null
    const fetchMock = installApiMock({
      "GET /api/auth/me": () => jsonResponse(meContext.user),
      "GET /api/me/context": () => jsonResponse(meContext),
      "POST /api/projects": async (request) => {
        postBody = await request.json()
        return jsonResponse({ ...project, key: "beta", name: "Beta" }, 201)
      },
    })
    const user = userEvent.setup()
    renderApp("/projects")

    await screen.findByRole("heading", { level: 1, name: "Проекты" })
    await user.click(screen.getByRole("button", { name: "Создать проект" }))

    const dialog = await screen.findByRole("dialog", { name: "Новый проект" })
    await user.type(within(dialog).getByLabelText("Ключ проекта"), "beta")
    await user.type(within(dialog).getByLabelText("Название"), "Beta")
    await user.click(within(dialog).getByRole("button", { name: "Создать" }))

    await waitFor(() => {
      expect(postBody).toEqual({
        key: "beta",
        name: "Beta",
        description: null,
        defaultBranch: "main",
      })
    })
    expect(requestsTo(fetchMock, "POST", "/api/projects")).toHaveLength(1)
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    })
    await waitFor(() => {
      expect(requestsTo(fetchMock, "GET", "/api/me/context")).toHaveLength(2)
    })
  })

  it("starts a fresh create dialog after closing it", async () => {
    await i18n.changeLanguage("ru")
    installApiMock({
      "GET /api/auth/me": () => jsonResponse(meContext.user),
      "GET /api/me/context": () => jsonResponse(meContext),
    })
    const user = userEvent.setup()
    renderApp("/projects")

    await screen.findByRole("heading", { level: 1, name: "Проекты" })
    await user.click(screen.getByRole("button", { name: "Создать проект" }))
    const first = await screen.findByRole("dialog", { name: "Новый проект" })
    await user.type(within(first).getByLabelText("Ключ проекта"), "beta")
    await user.click(within(first).getByRole("button", { name: "Отмена" }))

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    })
    await user.click(screen.getByRole("button", { name: "Создать проект" }))
    const second = await screen.findByRole("dialog", { name: "Новый проект" })
    expect(within(second).getByLabelText("Ключ проекта")).toHaveValue("")
  })

  it("shows card skeletons while the context loads", async () => {
    await i18n.changeLanguage("ru")
    installApiMock({
      "GET /api/auth/me": () => jsonResponse(meContext.user),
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
      "GET /api/auth/me": () => jsonResponse(meContext.user),
      "GET /api/me/context": () => jsonResponse({ ...meContext, projects: [] }),
    })
    renderApp("/projects")

    expect(
      await screen.findByText("Проектов пока нет. Создайте первый проект."),
    ).toBeInTheDocument()
  })

  it("shows the error banner and retries the context", async () => {
    await i18n.changeLanguage("ru")
    let attempts = 0
    const fetchMock = installApiMock({
      "GET /api/auth/me": () => jsonResponse(meContext.user),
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
    installApiMock({
      "GET /api/auth/me": () => jsonResponse(meContext.user),
      "GET /api/me/context": () => jsonResponse(meContext),
    })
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
      "GET /api/auth/me": () => jsonResponse(meContext.user),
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
