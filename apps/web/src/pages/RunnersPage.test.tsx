import { configure, fireEvent, screen, waitFor, within } from "@testing-library/react"

import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"
import { i18n } from "../i18n"
import { installApiMock, jsonResponse } from "../test/apiMock"
import {
  meContext,
  member,
  project,
  registrationToken,
  runner,
  runnerDetail,
  runnerId,
  runnerList,
  user,
} from "../test/fixtures"
import { installShellApi } from "../test/miniRouter"
import { renderApp } from "../test/render"

configure({ asyncUtilTimeout: 5_000 })

type FetchMock = ReturnType<typeof installApiMock>

const requestPaths = (fetchMock: FetchMock): string[] =>
  fetchMock.mock.calls.map(([input]) => new URL(input.url, "http://localhost").pathname)

const shellRoutes = () => ({
  "GET /api/me/context": () => jsonResponse(meContext),
  "GET /api/auth/me": () => jsonResponse(user),
  "GET /api/projects": () => jsonResponse({ items: [project], nextCursor: null }),
  "GET /api/projects/alpha": () => jsonResponse(project),
  "GET /api/projects/alpha/members": () => jsonResponse({ items: [member("owner")], nextCursor: null }),
})

const runnerRoutes = () => ({
  ...shellRoutes(),
  "GET /api/runners": () => jsonResponse(runnerList),
  [`GET /api/runners/${runnerId}`]: () => jsonResponse(runnerDetail),
})

const countPath = (fetchMock: FetchMock, path: string): number =>
  requestPaths(fetchMock).filter((requestPath) => requestPath === path).length

const countProjectRunnerPaths = (fetchMock: FetchMock): number =>
  requestPaths(fetchMock).filter((requestPath) =>
    /^\/api\/projects\/[^/]+\/runners$/.test(requestPath),
  ).length

describe("RunnersPage", () => {
  it("renders runner cards from one read model call", async () => {
    await i18n.changeLanguage("ru")
    installShellApi()
    const fetchMock = installApiMock(runnerRoutes())
    renderApp("/runners")

    expect(await screen.findByText("build-box")).toBeInTheDocument()
    expect(screen.getByText("linux / x64")).toBeInTheDocument()
    expect(screen.getByText("1.4.0")).toBeInTheDocument()
    expect(screen.getByText("Онлайн")).toBeInTheDocument()
    expect(screen.getByText("Активность 2 мин назад")).toBeInTheDocument()
    expect(countPath(fetchMock, "/api/runners")).toBe(1)
    expect(countProjectRunnerPaths(fetchMock)).toBe(0)
  })

  it("loads the runner detail on demand", async () => {
    await i18n.changeLanguage("ru")
    installShellApi()
    const fetchMock = installApiMock(runnerRoutes())
    const userEventApi = userEvent.setup()
    renderApp("/runners")

    expect(await screen.findByText("build-box")).toBeInTheDocument()
    expect(countPath(fetchMock, `/api/runners/${runnerId}`)).toBe(0)

    await userEventApi.click(screen.getByRole("button", { name: "Детали" }))
    const sheet = await screen.findByRole("dialog")
    expect(await within(sheet).findByText("Runner: build-box")).toBeInTheDocument()
    expect(within(sheet).getByText("Активность 2 мин назад")).toBeInTheDocument()
    expect(within(sheet).getByText("Хранить интенты")).toBeInTheDocument()
    expect(countPath(fetchMock, `/api/runners/${runnerId}`)).toBe(1)
  })

  it("renames a runner owned by the caller", async () => {
    await i18n.changeLanguage("ru")
    installShellApi()
    let listCalls = 0
    const fetchMock = installApiMock({
      ...runnerRoutes(),
      "GET /api/runners": () => {
        listCalls += 1
        return jsonResponse(
          listCalls === 1
            ? runnerList
            : { items: [{ ...runner, name: "build-box-2" }], nextCursor: null },
        )
      },
      [`PATCH /api/runners/${runnerId}`]: async (request) => {
        const body = (await request.json()) as { name: string }
        expect(new URL(request.url, "http://localhost").pathname).toBe(`/api/runners/${runnerId}`)
        expect(body).toEqual({ name: "build-box-2" })
        return jsonResponse({ ...runner, name: body.name })
      },
    })
    const userEventApi = userEvent.setup()
    renderApp("/runners")

    expect(await screen.findByText("build-box")).toBeInTheDocument()
    expect(await screen.findByRole("button", { name: "Переименовать" })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Новый токен" })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Отозвать" })).toBeInTheDocument()

    await userEventApi.click(screen.getByRole("button", { name: "Переименовать" }))
    const input = screen.getByRole("textbox", { name: "Имя" })
    await userEventApi.clear(input)
    await userEventApi.type(input, "build-box-2")
    await userEventApi.click(screen.getByRole("button", { name: "Сохранить" }))

    expect(await screen.findByText("build-box-2")).toBeInTheDocument()
    expect(fetchMock.mock.calls.filter(([input]) => input.method === "PATCH")).toHaveLength(1)
  })

  it("hides the actions from a non-owner", async () => {
    await i18n.changeLanguage("ru")
    installShellApi()
    const foreignRunner = { ...runner, ownerUserId: "00000000-0000-4000-8000-000000000099" }
    installApiMock({
      ...runnerRoutes(),
      "GET /api/runners": () => jsonResponse({ items: [foreignRunner], nextCursor: null }),
    })
    renderApp("/runners")

    expect(await screen.findByText("build-box")).toBeInTheDocument()
    expect(await screen.findByRole("button", { name: "Подключить раннер" })).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Переименовать" })).toBeNull()
    expect(screen.queryByRole("button", { name: "Новый токен" })).toBeNull()
    expect(screen.queryByRole("button", { name: "Отозвать" })).toBeNull()
    expect(screen.getByText("Только просмотр")).toBeInTheDocument()
  })

  it("creates a project registration token for an owner", async () => {
    await i18n.changeLanguage("ru")
    installShellApi()
    const editorContext = {
      ...meContext,
      projects: meContext.projects.map((contextProject) =>
        contextProject.key === "alpha"
          ? { ...contextProject, role: "editor" as const }
          : contextProject,
      ),
    }
    installApiMock({
      ...runnerRoutes(),
      "GET /api/me/context": () => jsonResponse(editorContext),
    })
    const editorView = renderApp("/runners")

    expect(await screen.findByText("build-box")).toBeInTheDocument()
    expect(await screen.findByRole("button", { name: "Переименовать" })).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Подключить раннер" })).toBeNull()
    editorView.unmount()

    installShellApi()
    const fetchMock = installApiMock({
      ...runnerRoutes(),
      "POST /api/projects/alpha/runners/registration-token": (request) => {
        expect(new URL(request.url, "http://localhost").pathname).toBe(
          "/api/projects/alpha/runners/registration-token",
        )
        return jsonResponse(registrationToken)
      },
    })
    const userEventApi = userEvent.setup()
    renderApp("/runners")

    expect(await screen.findByText("build-box")).toBeInTheDocument()
    await userEventApi.click(await screen.findByRole("button", { name: "Подключить раннер" }))
    const dialog = await screen.findByRole("dialog")
    expect(within(dialog).getByRole("option", { name: "Alpha" })).toBeInTheDocument()
    await userEventApi.selectOptions(
      within(dialog).getByRole("combobox", { name: "Проект" }),
      "alpha",
    )
    await userEventApi.click(
      within(dialog).getByRole("button", { name: "Создать токен регистрации" }),
    )

    expect(await within(dialog).findByText("reg-token-123")).toBeInTheDocument()
    expect(within(dialog).getByText(/Действует до/)).toBeInTheDocument()
    expect(countPath(fetchMock, "/api/projects/alpha/runners/registration-token")).toBe(1)
  })

  it("shows skeleton cards while the read model loads", async () => {
    await i18n.changeLanguage("ru")
    installShellApi()
    installApiMock({
      ...runnerRoutes(),
      "GET /api/runners": () => new Promise<Response>(() => undefined),
    })
    const view = renderApp("/runners")

    await waitFor(() => {
      expect(view.container.querySelectorAll(".p-skeleton").length).toBeGreaterThanOrEqual(3)
    })
    expect(view.container.querySelector(".p-screen__cards[aria-busy='true']")).not.toBeNull()
    view.unmount()
  })

  it("shows the error banner and retries the read model", async () => {
    await i18n.changeLanguage("ru")
    installShellApi()
    let listCalls = 0
    const fetchMock = installApiMock({
      ...runnerRoutes(),
      "GET /api/runners": () => {
        listCalls += 1
        return listCalls === 1
          ? jsonResponse({ code: "INTERNAL", message: "boom" }, 500)
          : jsonResponse(runnerList)
      },
    })
    const userEventApi = userEvent.setup()
    renderApp("/runners")

    expect(
      await screen.findByText("Не получилось загрузить. Повторите попытку."),
    ).toBeInTheDocument()
    await userEventApi.click(screen.getByRole("button", { name: "Повторить" }))
    expect(await screen.findByText("build-box")).toBeInTheDocument()
    expect(countPath(fetchMock, "/api/runners")).toBe(2)
  })

  it("shows the offline banner on the global surface", async () => {
    await i18n.changeLanguage("ru")
    installShellApi()
    installApiMock(runnerRoutes())
    renderApp("/runners")

    expect(await screen.findByText("build-box")).toBeInTheDocument()
    fireEvent(window, new Event("offline"))
    await waitFor(() => {
      expect(document.querySelector(".p-banner--danger")).toHaveTextContent(
        "Нет связи. Показаны последние загруженные данные.",
      )
    })
    fireEvent(window, new Event("online"))
    await waitFor(() => {
      expect(document.querySelector(".p-banner--danger")).toBeNull()
    })
  })

  it("renders the empty state with the connect action", async () => {
    await i18n.changeLanguage("ru")
    installShellApi()
    installApiMock({
      ...runnerRoutes(),
      "GET /api/runners": () => jsonResponse({ items: [], nextCursor: null }),
    })
    renderApp("/runners")

    expect(await screen.findByText("Ни одного раннера.")).toBeInTheDocument()
    expect(screen.getByText("Подключите машину, чтобы работа началась.")).toBeInTheDocument()
    expect(await screen.findByRole("button", { name: "Подключить раннер" })).toBeInTheDocument()
  })

  it("refetches the read model from the refresh action", async () => {
    await i18n.changeLanguage("ru")
    installShellApi()
    const fetchMock = installApiMock(runnerRoutes())
    const userEventApi = userEvent.setup()
    renderApp("/runners")

    expect(await screen.findByText("build-box")).toBeInTheDocument()
    await userEventApi.click(screen.getByRole("button", { name: "Обновить" }))

    await waitFor(() => {
      expect(countPath(fetchMock, "/api/runners")).toBe(2)
    })
  })

  it("opens the runner detail from the runner query parameter", async () => {
    await i18n.changeLanguage("ru")
    installShellApi()
    const fetchMock = installApiMock(runnerRoutes())
    const view = renderApp(`/runners?runner=${runnerId}`)

    const sheet = await screen.findByRole("dialog")
    expect(await within(sheet).findByText("Runner: build-box")).toBeInTheDocument()
    expect(countPath(fetchMock, `/api/runners/${runnerId}`)).toBe(1)
    view.unmount()

    const unknownRunnerId = "00000000-0000-4000-8000-0000000000ff"
    installShellApi()
    const unknownMock = installApiMock(runnerRoutes())
    renderApp(`/runners?runner=${unknownRunnerId}`)

    expect(await screen.findByText("build-box")).toBeInTheDocument()
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull()
    })
    expect(countPath(unknownMock, `/api/runners/${unknownRunnerId}`)).toBe(0)
  })
})
