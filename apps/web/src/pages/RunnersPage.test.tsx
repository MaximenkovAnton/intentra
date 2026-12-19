import { configure, fireEvent, screen, waitFor, within } from "@testing-library/react"

import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"
import type { QueueView } from "@intentra/contracts"
import type { RunnerSummary } from "../api/types"
import { i18n } from "../i18n"
import { installApiMock, jsonResponse } from "../test/apiMock"
import {
  intentId,
  isoNow,
  meContext,
  member,
  project,
  queueView,
  registrationToken,
  runner,
  runnerDetail,
  runnerId,
  runnerList,
  runnerSummary,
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
  "GET /api/projects": () =>
    jsonResponse({
      items: [{ ...project, workspaceKey: "platform" }],
      nextCursor: null,
    }),
  "GET /api/projects/alpha": () => jsonResponse(project),
  "GET /api/projects/alpha/members": () => jsonResponse({ items: [member("owner")], nextCursor: null }),
})

const runnerRoutes = () => ({
  ...shellRoutes(),
  "GET /api/runners": () => jsonResponse(runnerList),
  "GET /api/workspaces/platform/queue": () => jsonResponse(queueView),
  [`GET /api/runners/${runnerId}`]: () => jsonResponse(runnerDetail),
})

const countPath = (fetchMock: FetchMock, path: string): number =>
  requestPaths(fetchMock).filter((requestPath) => requestPath === path).length

const deleteCalls = (fetchMock: FetchMock, path: string): number =>
  fetchMock.mock.calls.filter(
    ([input]) =>
      input.method === "DELETE" && new URL(input.url, "http://localhost").pathname === path,
  ).length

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
    expect(within(sheet).getByRole("link", { name: "Хранить интенты" })).toHaveAttribute(
      "href",
      `/intents/${intentId}`,
    )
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
            : { items: [{ ...runnerSummary, name: "build-box-2" }], nextCursor: null },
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

  it("asks before revoking a runner and focuses the safe action", async () => {
    await i18n.changeLanguage("ru")
    installShellApi()
    const fetchMock = installApiMock({
      ...runnerRoutes(),
      [`DELETE /api/runners/${runnerId}`]: () => new Response(null, { status: 204 }),
    })
    const userEventApi = userEvent.setup()
    renderApp("/runners")

    expect(await screen.findByText("build-box")).toBeInTheDocument()
    await userEventApi.click(screen.getByRole("button", { name: "Отозвать" }))
    const confirm = await screen.findByRole("dialog", { name: "Отозвать раннер?" })
    expect(deleteCalls(fetchMock, `/api/runners/${runnerId}`)).toBe(0)
    expect(
      within(confirm).getByText("«build-box» потеряет доступ к центру и перестанет получать задачи."),
    ).toBeInTheDocument()
    await waitFor(() => {
      expect(within(confirm).getByRole("button", { name: "Оставить" })).toHaveFocus()
    })

    await userEventApi.click(within(confirm).getByRole("button", { name: "Отозвать раннер" }))
    await waitFor(() => {
      expect(deleteCalls(fetchMock, `/api/runners/${runnerId}`)).toBe(1)
    })
    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "Отозвать раннер?" })).toBeNull()
    })
  })

  it("keeps a revoke error in the confirmation dialog", async () => {
    await i18n.changeLanguage("ru")
    installShellApi()
    installApiMock({
      ...runnerRoutes(),
      [`DELETE /api/runners/${runnerId}`]: () =>
        jsonResponse({ code: "CONFLICT", message: "Runner is revoked" }, 409),
    })
    const userEventApi = userEvent.setup()
    renderApp("/runners")

    expect(await screen.findByText("build-box")).toBeInTheDocument()
    await userEventApi.click(screen.getByRole("button", { name: "Отозвать" }))
    const confirm = await screen.findByRole("dialog", { name: "Отозвать раннер?" })
    await userEventApi.click(within(confirm).getByRole("button", { name: "Отозвать раннер" }))

    expect(
      await within(confirm).findByText(
        "Данные уже существуют или конфликтуют с текущим состоянием.",
      ),
    ).toBeInTheDocument()
    expect(screen.getByRole("dialog", { name: "Отозвать раннер?" })).toBeInTheDocument()

    await userEventApi.click(within(confirm).getByRole("button", { name: "Оставить" }))
    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "Отозвать раннер?" })).toBeNull()
    })
    expect(
      await screen.findByText("Данные уже существуют или конфликтуют с текущим состоянием."),
    ).toBeInTheDocument()
  })

  it("confirms the revoke from the runner detail sheet", async () => {
    await i18n.changeLanguage("ru")
    installShellApi()
    const fetchMock = installApiMock({
      ...runnerRoutes(),
      [`DELETE /api/runners/${runnerId}`]: () => new Response(null, { status: 204 }),
    })
    const userEventApi = userEvent.setup()
    renderApp("/runners")

    expect(await screen.findByText("build-box")).toBeInTheDocument()
    await userEventApi.click(screen.getByRole("button", { name: "Детали" }))
    const sheet = await screen.findByRole("dialog")
    expect(await within(sheet).findByText("Runner: build-box")).toBeInTheDocument()
    await userEventApi.click(within(sheet).getByRole("button", { name: "Отозвать" }))
    const confirm = await screen.findByRole("dialog", { name: "Отозвать раннер?" })
    expect(deleteCalls(fetchMock, `/api/runners/${runnerId}`)).toBe(0)

    await userEventApi.click(within(confirm).getByRole("button", { name: "Отозвать раннер" }))
    await waitFor(() => {
      expect(deleteCalls(fetchMock, `/api/runners/${runnerId}`)).toBe(1)
    })
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull()
    })
  })

  it("hides the actions from a non-owner", async () => {
    await i18n.changeLanguage("ru")
    installShellApi()
    const foreignRunner = {
      ...runnerSummary,
      ownerUserId: "00000000-0000-4000-8000-000000000099",
    }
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
    expect(screen.queryByText("Пин версии")).toBeNull()
    expect(screen.queryByText("Обновление")).toBeNull()
    expect(screen.queryByText("Автообновление")).toBeNull()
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
    const token =
      "reg-token-123-ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-abcdefghijklmnopqrstuvwxyz"
    const fetchMock = installApiMock({
      ...runnerRoutes(),
      "POST /api/projects/alpha/runners/registration-token": (request) => {
        expect(new URL(request.url, "http://localhost").pathname).toBe(
          "/api/projects/alpha/runners/registration-token",
        )
        return jsonResponse({ ...registrationToken, token })
      },
    })
    const userEventApi = userEvent.setup()
    renderApp("/runners")

    expect(await screen.findByText("build-box")).toBeInTheDocument()
    await userEventApi.click(await screen.findByRole("button", { name: "Подключить раннер" }))
    const dialog = await screen.findByRole("dialog")
    await userEventApi.click(within(dialog).getByRole("button", { name: /Проект/ }))
    await userEventApi.click(await screen.findByRole("option", { name: "Alpha" }))
    await userEventApi.click(
      within(dialog).getByRole("button", { name: "Создать токен регистрации" }),
    )

    expect(await within(dialog).findByText(token)).toBeInTheDocument()
    expect(within(dialog).getByText(/Действует до/)).toBeInTheDocument()
    const serverUrl = `${window.location.protocol === "https:" ? "wss:" : "ws:"}//${window.location.host}/api/runners/ws`
    expect(
      within(dialog).getByText(
        `intentra daemon register --server ${serverUrl} --token ${token} --name my-runner`,
      ),
    ).toBeInTheDocument()
    expect(within(dialog).getByText(/Имя машины, проект, heartbeat/)).toBeInTheDocument()
    expect(within(dialog).getByRole("button", { name: "Скопировать" })).toBeInTheDocument()
    expect(within(dialog).getByRole("button", { name: "Скопировать команду" })).toBeInTheDocument()
    await userEventApi.click(within(dialog).getByRole("button", { name: "Готово" }))
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull()
    })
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

  it("groups runners by project, shows project state and keeps the owner in the row", async () => {
    await i18n.changeLanguage("ru")
    installShellApi()
    const alphaProject = {
      ...project,
      workspaceId: "00000000-0000-4000-8000-0000000000aa",
      workspaceKey: "platform",
    }
    const betaProject = {
      ...project,
      id: "00000000-0000-4000-8000-000000000012",
      key: "beta",
      name: "Beta",
      workspaceId: "00000000-0000-4000-8000-0000000000aa",
      workspaceKey: "platform",
    }
    const gammaProject = {
      ...project,
      id: "00000000-0000-4000-8000-000000000013",
      key: "gamma",
      name: "Gamma",
      workspaceId: "00000000-0000-4000-8000-0000000000aa",
      workspaceKey: "platform",
    }
    const gammaContext = {
      id: gammaProject.id,
      key: gammaProject.key,
      name: gammaProject.name,
      role: "owner" as const,
      counts: { intents: 0, openIntents: 0, members: 1, runners: 0, openEscalations: 0 },
    }
    const runnerFor = (
      id: string,
      name: string,
      projectKey: string,
      ownerName: string,
      status: RunnerSummary["status"],
    ): RunnerSummary => ({
      ...runnerSummary,
      id,
      name,
      projectKeys: [projectKey],
      ownerName,
      ownerUserId: `${id}-owner`,
      status,
    })
    installApiMock({
      ...shellRoutes(),
      "GET /api/me/context": () =>
        jsonResponse({ ...meContext, projects: [...meContext.projects, gammaContext] }),
      "GET /api/projects": () =>
        jsonResponse({ items: [alphaProject, betaProject, gammaProject], nextCursor: null }),
      "GET /api/runners": () =>
        jsonResponse({
          items: [
            runnerFor("alpha-runner", "alpha-runner", "alpha", "Анна", "online"),
            runnerFor("beta-runner", "beta-runner", "beta", "Борис", "offline"),
          ],
          nextCursor: null,
        }),
    })
    const userEventApi = userEvent.setup()
    renderApp("/runners")

    expect(await screen.findByText("alpha-runner")).toBeInTheDocument()
    expect(
      [...document.querySelectorAll(".runner-project-group > .p-screen__header h3")].map(
        (element) => element.textContent,
      ),
    ).toEqual(["Alpha", "Beta", "Gamma"])
    const groups = [...document.querySelectorAll(".runner-project-group")]
    const alphaGroup = groups[0] as HTMLElement
    const betaGroup = groups[1] as HTMLElement
    const gammaGroup = groups[2] as HTMLElement
    expect(within(alphaGroup).getByText("Раннер есть")).toBeInTheDocument()
    expect(within(alphaGroup).getByText("Анна")).toBeInTheDocument()
    expect(within(betaGroup).getByText("Раннер офлайн")).toBeInTheDocument()
    expect(within(betaGroup).getByText("Борис")).toBeInTheDocument()
    expect(within(gammaGroup).getByText("Нужен раннер")).toBeInTheDocument()
    expect(within(gammaGroup).getByText("На проекте ещё нет раннеров.")).toBeInTheDocument()

    await userEventApi.click(
      within(gammaGroup).getByRole("button", { name: "Подключить раннер" }),
    )
    const dialog = await screen.findByRole("dialog", { name: "Подключить раннер" })
    expect(within(dialog).getByRole("button", { name: /Проект/ })).toHaveTextContent("Gamma")
  })

  it("shows the working, free and reserved slots on a grouped runner card", async () => {
    await i18n.changeLanguage("ru")
    installShellApi()
    installApiMock({
      ...runnerRoutes(),
      "GET /api/workspaces/platform/queue": () =>
        jsonResponse({
          ...queueView,
          totals: { queued: 1, active: 3, capacity: 5, free: 2, reserved: 1 },
          runners: [
            {
              runnerId,
              name: "build-box",
              online: true,
              capacity: 5,
              reserved: 1,
              free: 2,
              batchPausedAt: null,
            },
          ],
        }),
    })
    renderApp("/runners")

    const card = (await screen.findByText("build-box")).closest(".p-card")
    if (card === null) throw new Error("the runner card is absent")
    expect(await within(card as HTMLElement).findByText("В работе")).toBeInTheDocument()
    expect(within(card as HTMLElement).getByText("3")).toBeInTheDocument()
    expect(within(card as HTMLElement).getByText("Свободно")).toBeInTheDocument()
    expect(within(card as HTMLElement).getByText("2")).toBeInTheDocument()
    expect(within(card as HTMLElement).getByText("Резерв под ответы")).toBeInTheDocument()
    expect(within(card as HTMLElement).getByText("1")).toBeInTheDocument()
    expect(screen.queryByText("Активная задача")).toBeNull()
  })

  it("keeps revoked runners out of the project groups and in one collapsed section", async () => {
    await i18n.changeLanguage("ru")
    installShellApi()
    const revokedOwn = (id: string): RunnerSummary => ({
      ...runnerSummary,
      id,
      name: id,
      ownerUserId: user.id,
      ownerName: "Яна",
      status: "online",
      revokedAt: new Date().toISOString(),
    })
    const foreign = (id: string, ownerUserId: string, ownerName: string, revoked: boolean): RunnerSummary => ({
      ...runnerSummary,
      id,
      name: id,
      ownerUserId,
      ownerName,
      status: "online",
      revokedAt: revoked ? new Date().toISOString() : null,
    })
    installApiMock({
      ...shellRoutes(),
      "GET /api/runners": () =>
        jsonResponse({
          items: [
            foreign("anna-active", "anna-owner", "Анна", false),
            revokedOwn("old-box"),
            revokedOwn("old-desk"),
            foreign("old-anna", "anna-owner", "Анна", true),
          ],
          nextCursor: null,
        }),
    })
    renderApp("/runners")

    expect(await screen.findByText("anna-active")).toBeInTheDocument()
    const details = document.querySelectorAll("details.runner-revoked")
    expect(details).toHaveLength(1)
    const revokedDetails = details[0] as HTMLDetailsElement
    expect(revokedDetails.open).toBe(false)
    expect(revokedDetails.querySelector("summary")?.textContent).toBe("Отозванные")

    const groups = document.querySelectorAll(".runner-project-group")
    expect(groups).toHaveLength(1)
    const groupText = [...groups].map((element) => element.textContent ?? "").join(" ")
    for (const name of ["old-box", "old-desk", "old-anna"]) {
      expect(groupText).not.toContain(name)
    }
    const lastGroup = groups[groups.length - 1] as HTMLElement
    expect(
      lastGroup.compareDocumentPosition(revokedDetails) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    expect(revokedDetails.closest(".runner-project-group")).toBeNull()

    expect(within(revokedDetails).getAllByText("Отозван")).toHaveLength(3)
    const revokedText = revokedDetails.textContent ?? ""
    for (const literal of ["old-box", "old-desk", "old-anna", "Детали", "Только просмотр"]) {
      expect(revokedText).toContain(literal)
    }
    expect(revokedText).not.toContain("Онлайн")
    for (const label of ["Переименовать", "Новый токен", "Отозвать", "Обновление", "Автообновление"]) {
      expect(screen.queryByText(label)).toBeNull()
    }
  })

  it("tells the caller when only the first page of runners is shown", async () => {
    await i18n.changeLanguage("ru")
    installShellApi()
    installApiMock({
      ...shellRoutes(),
      "GET /api/runners": () => jsonResponse({ items: [runnerSummary], nextCursor: "cursor-1" }),
    })
    const view = renderApp("/runners")

    expect(await screen.findByText("Показаны первые 50")).toBeInTheDocument()
    view.unmount()

    installShellApi()
    installApiMock({
      ...shellRoutes(),
      "GET /api/runners": () => jsonResponse({ items: [runnerSummary], nextCursor: null }),
    })
    renderApp("/runners")
    expect(await screen.findByText("build-box")).toBeInTheDocument()
    await waitFor(() => {
      expect(screen.queryByText("Показаны первые 50")).toBeNull()
    })
  })

  it("scrolls the deep-linked runner row into view once and highlights it without opening the sheet", async () => {
    await i18n.changeLanguage("ru")
    installShellApi()
    const scrollIntoView = vi.fn()
    const original = Element.prototype.scrollIntoView
    Element.prototype.scrollIntoView = scrollIntoView
    try {
      const fetchMock = installApiMock(runnerRoutes())
      const view = renderApp(`/runners?runner=${runnerId}`)

      expect(await screen.findByText("build-box")).toBeInTheDocument()
      const row = document.getElementById(`runner-${runnerId}`)
      if (row === null) throw new Error("the highlighted runner row is absent")
      expect(row).toHaveClass("p-runner-row--highlight")
      expect(row.className.match(/p-runner-row--highlight/g)).toHaveLength(1)

      await waitFor(() => expect(scrollIntoView).toHaveBeenCalledTimes(1))
      expect(scrollIntoView.mock.instances[0]).toBe(row)
      expect(scrollIntoView).toHaveBeenCalledWith({ block: "center" })
      expect(screen.queryByRole("dialog")).toBeNull()
      expect(countPath(fetchMock, `/api/runners/${runnerId}`)).toBe(0)
      expect(view.router.state.location.search).toEqual({ runner: runnerId })
      view.unmount()
    } finally {
      Element.prototype.scrollIntoView = original
    }
  })

  it("keeps the runner URL when the detail sheet closes", async () => {
    await i18n.changeLanguage("ru")
    installShellApi()
    const original = Element.prototype.scrollIntoView
    Element.prototype.scrollIntoView = vi.fn()
    try {
      const userEventApi = userEvent.setup()
      installApiMock(runnerRoutes())
      const view = renderApp(`/runners?runner=${runnerId}`)

      expect(await screen.findByText("build-box")).toBeInTheDocument()
      await userEventApi.click(screen.getByRole("button", { name: "Детали" }))
      const sheet = await screen.findByRole("dialog")
      expect(await within(sheet).findByText("Runner: build-box")).toBeInTheDocument()

      await userEventApi.keyboard("{Escape}")

      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
      expect(view.router.state.location.pathname).toBe("/runners")
      expect(view.router.state.location.search).toEqual({ runner: runnerId })
    } finally {
      Element.prototype.scrollIntoView = original
    }
  })

  it("puts the capacity hero and the project queue above the runner list", async () => {
    await i18n.changeLanguage("ru")
    installShellApi()
    installApiMock({
      ...runnerRoutes(),
      "GET /api/workspaces/platform/queue": () =>
        jsonResponse({
          ...queueView,
          totals: { queued: 1, active: 1, capacity: 2, free: 1, reserved: 1 },
          runners: [
            {
              runnerId,
              name: "build-box",
              online: true,
              capacity: 2,
              reserved: 1,
              free: 1,
              batchPausedAt: null,
            },
          ],
        }),
    })
    renderApp("/runners")

    expect(await screen.findByRole("heading", { name: "Ёмкость" })).toBeInTheDocument()
    expect(screen.getByText("пакетные · интерактивные · свободно")).toBeInTheDocument()
    expect(screen.getByRole("heading", { name: "Очередь по проектам" })).toBeInTheDocument()
    expect(screen.getByText("Ждёт свободный слот")).toBeInTheDocument()

    const capacity = screen.getByRole("heading", { name: "Ёмкость" })
    const queueTitle = screen.getByRole("heading", { name: "Очередь по проектам" })
    const runnerCard = await screen.findByText("build-box")
    expect(
      capacity.compareDocumentPosition(queueTitle) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    expect(
      queueTitle.compareDocumentPosition(runnerCard) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
  })

  it("scopes the queue read by the workspace and project search params", async () => {
    await i18n.changeLanguage("ru")
    installShellApi()
    const scopedQueue: QueueView = {
      ...queueView,
      workspaceKey: "design",
      projects: [
        queueView.projects[0] as QueueView["projects"][number],
        {
          ...(queueView.projects[0] as QueueView["projects"][number]),
          projectKey: "beta",
          projectName: "Beta",
        },
      ],
    }
    const fetchMock = installApiMock({
      ...runnerRoutes(),
      "GET /api/workspaces/design/queue": () => jsonResponse(scopedQueue),
    })
    const view = renderApp("/runners?workspace=design&project=alpha")

    expect((await screen.findAllByRole("heading", { name: "Alpha" })).length).toBeGreaterThanOrEqual(1)
    expect(countPath(fetchMock, "/api/workspaces/design/queue")).toBe(1)
    expect(countPath(fetchMock, "/api/workspaces/platform/queue")).toBe(0)
    expect(screen.queryByRole("heading", { name: "Beta" })).toBeNull()
    expect(screen.getByText("build-box")).toBeInTheDocument()
    expect(view.router.state.location.search).toEqual({ workspace: "design", project: "alpha" })
    view.unmount()
  })

  it("pauses batch builds for the runner owner with the batch-pause body", async () => {
    await i18n.changeLanguage("ru")
    installShellApi()
    const bodies: unknown[] = []
    let listCalls = 0
    const fetchMock = installApiMock({
      ...runnerRoutes(),
      "GET /api/runners": () => {
        listCalls += 1
        return jsonResponse(
          listCalls === 1
            ? runnerList
            : {
                items: [{ ...runnerSummary, batchPausedAt: isoNow }],
                nextCursor: null,
              },
        )
      },
      [`PUT /api/runners/${runnerId}/batch-pause`]: async (request) => {
        expect(request.method).toBe("PUT")
        expect(new URL(request.url, "http://localhost").pathname).toBe(
          `/api/runners/${runnerId}/batch-pause`,
        )
        bodies.push(await request.json())
        return jsonResponse({ ...runner, batchPausedAt: isoNow })
      },
    })
    const userEventApi = userEvent.setup()
    renderApp("/runners")

    await userEventApi.click(await screen.findByRole("button", { name: "Пауза сборок" }))

    await waitFor(() => expect(bodies).toEqual([{ paused: true }]))
    expect(
      await screen.findByRole("button", { name: "Возобновить сборки" }),
    ).toBeInTheDocument()
    expect(countPath(fetchMock, "/api/runners")).toBe(2)
  })

  it("hides the batch pause from a non-owner", async () => {
    await i18n.changeLanguage("ru")
    installShellApi()
    const foreignRunner = {
      ...runnerSummary,
      ownerUserId: "00000000-0000-4000-8000-000000000099",
    }
    installApiMock({
      ...runnerRoutes(),
      "GET /api/runners": () => jsonResponse({ items: [foreignRunner], nextCursor: null }),
    })
    renderApp("/runners")

    expect(await screen.findByText("build-box")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Пауза сборок" })).toBeNull()
    expect(screen.queryByRole("button", { name: "Возобновить сборки" })).toBeNull()
  })

  it("renders the project bindings as names and marks the stale ones on the runner row", async () => {
    await i18n.changeLanguage("ru")
    installShellApi()
    installApiMock({
      ...runnerRoutes(),
      "GET /api/runners": () =>
        jsonResponse({
          items: [{ ...runnerSummary, projectKeys: ["alpha"], staleProjectKeys: ["beta"] }],
          nextCursor: null,
        }),
    })
    renderApp("/runners")

    const card = (await screen.findByText("build-box")).closest(".p-card")
    if (card === null) throw new Error("the runner card is absent")
    expect(within(card as HTMLElement).getByText("Alpha")).toBeInTheDocument()
    expect(within(card as HTMLElement).getByText("Beta")).toBeInTheDocument()
    expect(within(card as HTMLElement).getByText("устарел")).toBeInTheDocument()
  })
})
