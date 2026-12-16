import { act, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { beforeEach, describe, expect, it } from "vitest"
import type { MeContext } from "@intentra/contracts"
import { i18n } from "../i18n"
import { installApiMock, jsonResponse } from "../test/apiMock"
import type { RouteHandler } from "../test/apiMock"
import {
  acceptanceEvidence,
  emptyEvidence,
  intentDetail,
  intentId,
  intentMessageList,
  intentOverview,
  meContext,
  planWithTasks,
  queueView,
  runnerGroupList,
  runnerList,
  specBundle,
  specVersionList,
  user,
  workflowList,
} from "../test/fixtures"
import { renderApp } from "../test/render"

const intentRoutes = (overrides: Record<string, RouteHandler> = {}): Record<string, RouteHandler> => ({
  "GET /api/auth/me": () => jsonResponse(user),
  "GET /api/me/context": () => jsonResponse(meContext),
  "GET /api/notifications": () => jsonResponse({ items: [], nextCursor: null, unreadCount: 0 }),
  "GET /api/notifications/unread-count": () => jsonResponse({ count: 0 }),
  "GET /api/workflows": () => jsonResponse(workflowList),
  "GET /api/runners": () => jsonResponse(runnerList),
  "GET /api/workspaces/platform/queue": () => jsonResponse(queueView),
  [`GET /api/intents/${intentId}`]: () => jsonResponse(intentDetail),
  [`GET /api/intents/${intentId}/overview`]: () => jsonResponse(intentOverview),
  [`GET /api/intents/${intentId}/messages`]: () => jsonResponse(intentMessageList),
  [`GET /api/intents/${intentId}/plan`]: () => jsonResponse(planWithTasks),
  [`GET /api/intents/${intentId}/evidence`]: () => jsonResponse(acceptanceEvidence),
  [`GET /api/intents/${intentId}/findings`]: () => jsonResponse({ items: [], nextCursor: null }),
  [`GET /api/intents/${intentId}/spec`]: () => jsonResponse(specBundle),
  [`GET /api/intents/${intentId}/spec/versions`]: () => jsonResponse(specVersionList),
  [`GET /api/intents/${intentId}/runner-groups`]: () => jsonResponse(runnerGroupList),
  ...overrides,
})

const viewerContext = (): MeContext =>
  ({
    ...meContext,
    activeProject: { ...meContext.activeProject, role: "viewer" },
    projects: meContext.projects.map((project) =>
      project.key === "alpha" ? { ...project, role: "viewer" } : project,
    ),
  }) as unknown as MeContext

describe("IntentShellPage", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("ru")
  })

  it("renders one intent screen with the header, conversation, batch card, aside and project-grouped summaries", async () => {
    installApiMock(intentRoutes())
    renderApp(`/intents/${intentId}`)

    const heading = await screen.findByRole("heading", { name: "Хранить интенты", level: 1 })
    const header = heading.closest(".p-intent-header")
    if (header === null) throw new Error("the intent header is absent")

    expect(document.querySelectorAll("h1")).toHaveLength(1)
    expect(
      await within(header as HTMLElement).findByRole("link", { name: "Платформа" }),
    ).toHaveAttribute("href", "/work?workspace=platform")
    expect(within(header as HTMLElement).getByRole("button", { name: "alpha" })).toBeInTheDocument()
    expect(within(header as HTMLElement).getByRole("button", { name: "beta" })).toBeInTheDocument()
    expect(within(header as HTMLElement).getByText("Высокий")).toBeInTheDocument()

    for (const name of ["Вопросы", "Обсуждение", "План", "Проверки", "Приёмка", "Сейчас"]) {
      expect(await screen.findByRole("heading", { name }), name).toBeInTheDocument()
    }
    expect(await screen.findByText("первое сообщение")).toBeInTheDocument()
    expect(screen.getByRole("heading", { name: "alpha", level: 3 })).toBeInTheDocument()
    expect(screen.getByRole("heading", { name: "beta", level: 3 })).toBeInTheDocument()
    expect(await screen.findByText("alpha · проверки пройдены")).toBeInTheDocument()

    expect(screen.getByRole("link", { name: "Открыть приёмку" })).toHaveAttribute(
      "href",
      `/intents/${intentId}?panel=acceptance`,
    )
    expect(screen.getByRole("progressbar", { name: "Прогресс по стадиям" })).toHaveAttribute(
      "aria-valuetext",
      expect.stringContaining("из 8"),
    )
  })

  it("opens a deep-linked panel and Back closes an opened panel", async () => {
    installApiMock(intentRoutes())
    const deepLink = renderApp(`/intents/${intentId}?panel=plan`)

    const deepPanel = await screen.findByRole("dialog", { name: "План" })
    expect(deepPanel).toBeInTheDocument()
    expect(deepLink.router.state.location.pathname).toBe(`/intents/${intentId}`)
    expect(deepLink.router.state.location.search).toEqual({ panel: "plan" })
    deepLink.unmount()

    const user = userEvent.setup()
    installApiMock(intentRoutes())
    const view = renderApp(`/intents/${intentId}`)
    await screen.findByRole("heading", { name: "Хранить интенты", level: 1 })

    await user.click(screen.getByRole("button", { name: "Открыть: План" }))
    expect(await screen.findByRole("dialog", { name: "План" })).toBeInTheDocument()
    expect(view.router.state.location.search).toEqual({ panel: "plan" })
    expect(view.router.history.length).toBe(2)

    act(() => {
      view.router.history.back()
    })

    await waitFor(() => expect(view.router.state.location.search).toEqual({}))
    expect(view.router.state.location.pathname).toBe(`/intents/${intentId}`)
    expect(screen.queryByRole("dialog")).toBeNull()
  })

  it("closes a panel from its close control and keeps only q", async () => {
    installApiMock(intentRoutes())
    const user = userEvent.setup()
    const view = renderApp(`/intents/${intentId}?panel=plan&q=first-message`)

    const panel = await screen.findByRole("dialog", { name: "План" })
    const closes = within(panel).getAllByRole("button", { name: "Закрыть" })
    expect(closes).toHaveLength(2)
    await user.click(closes[1]!)

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    expect(view.router.state.location.search).toEqual({ q: "first-message" })
    expect(view.router.state.location.pathname).toBe(`/intents/${intentId}`)
  })

  it("shows Start while only a stage-less front-office job is active", async () => {
    installApiMock(
      intentRoutes({
        [`GET /api/intents/${intentId}/overview`]: () =>
          jsonResponse({
            ...intentOverview,
            activeJob: { ...intentOverview.activeJob, stage: null },
          }),
        [`GET /api/intents/${intentId}/evidence`]: () => jsonResponse(emptyEvidence),
      }),
    )
    renderApp(`/intents/${intentId}`)

    await screen.findByRole("heading", { name: "Хранить интенты", level: 1 })
    const aside = await screen.findByRole("complementary", { name: "Сейчас" })
    expect(await within(aside).findByText("Активной стадии нет.")).toBeInTheDocument()
    expect(screen.getAllByRole("button", { name: "Начать" })).toHaveLength(2)
  })

  it("hides Start until the intent has a project scope", async () => {
    installApiMock(
      intentRoutes({
        [`GET /api/intents/${intentId}`]: () =>
          jsonResponse({
            ...intentDetail,
            intent: { ...intentDetail.intent, projectId: null, projects: [] },
          }),
        [`GET /api/intents/${intentId}/overview`]: () =>
          jsonResponse({
            ...intentOverview,
            activeJob: { ...intentOverview.activeJob, stage: null },
          }),
        [`GET /api/intents/${intentId}/evidence`]: () => jsonResponse(emptyEvidence),
      }),
    )
    renderApp(`/intents/${intentId}`)

    await screen.findByRole("heading", { name: "Хранить интенты", level: 1 })
    expect(screen.queryByRole("button", { name: "Начать" })).toBeNull()
  })

  it("hides Start while an active stage job blocks the front office", async () => {
    installApiMock(
      intentRoutes({
        [`GET /api/intents/${intentId}/overview`]: () => jsonResponse(intentOverview),
        [`GET /api/intents/${intentId}/evidence`]: () => jsonResponse(emptyEvidence),
      }),
    )
    renderApp(`/intents/${intentId}`)

    await screen.findByRole("heading", { name: "Хранить интенты", level: 1 })
    const aside = await screen.findByRole("complementary", { name: "Сейчас" })
    expect(await within(aside).findByText("Исполнение")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Начать" })).toBeNull()
  })

  it("renders the viewer screen without mutation controls", async () => {
    const fetchMock = installApiMock(
      intentRoutes({ "GET /api/me/context": () => jsonResponse(viewerContext()) }),
    )
    const user = userEvent.setup()
    renderApp(`/intents/${intentId}`)

    await screen.findByRole("heading", { name: "Хранить интенты", level: 1 })
    const viewerText = "Вы наблюдатель: можно смотреть, но не менять."
    expect(await screen.findByText(viewerText)).toBeInTheDocument()

    const radios = await screen.findAllByRole("radio")
    expect(radios.length).toBeGreaterThan(0)
    for (const radio of radios) {
      expect(radio).toBeDisabled()
    }

    for (const name of [
      "Ответить все",
      "Начать",
      "Пауза",
      "Сохранить",
      "Продолжить на авто",
      "Разделить",
      "Объединить",
      "Принять",
    ]) {
      expect(screen.queryByRole("button", { name }), name).toBeNull()
    }

    await user.click(screen.getByRole("button", { name: "Детали" }))
    const details = await screen.findByRole("dialog", { name: "Детали" })
    expect(within(details).getByText(viewerText)).toBeInTheDocument()
    expect(screen.getAllByText(viewerText)).toHaveLength(2)
    for (const name of ["Сохранить", "Разделить", "Объединить", "Продолжить на авто"]) {
      expect(within(details).queryByRole("button", { name }), name).toBeNull()
    }

    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(
          ([request]) =>
            request.method === "GET" &&
            new URL(request.url, "http://localhost").pathname ===
              `/api/intents/${intentId}/runner-groups`,
        ),
      ).toBe(true),
    )
    expect(
      fetchMock.mock.calls
        .map(([request]) => request.method)
        .filter((method) => ["POST", "PATCH", "PUT", "DELETE"].includes(method)),
    ).toHaveLength(0)
  })
})
