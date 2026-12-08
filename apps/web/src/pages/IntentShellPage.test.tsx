import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"
import { i18n } from "../i18n"
import { installApiMock, jsonResponse } from "../test/apiMock"
import {
  acceptanceEvidence,
  buildEvidence,
  intentDetail,
  intentId,
  intentMemory,
  intentMessageList,
  intentOverview,
  meContext,
  planWithTasks,
  specBundle,
  specVersionList,
  user,
  workflowList,
} from "../test/fixtures"
import { renderApp } from "../test/render"
import { createWaitingUpdateManager } from "../test/pwaUpdate"

const routes = (status: string, overrides: Record<string, (request: Request) => Response | Promise<Response>> = {}) => ({
  "GET /api/auth/me": () => jsonResponse(user),
  "GET /api/me/context": () => jsonResponse(meContext),
  [`GET /api/intents/${intentId}`]: () =>
    jsonResponse({ ...intentDetail, intent: { ...intentDetail.intent, status } }),
  [`GET /api/intents/${intentId}/overview`]: () => jsonResponse(intentOverview),
  [`GET /api/intents/${intentId}/messages`]: () => jsonResponse(intentMessageList),
  [`GET /api/intents/${intentId}/memory`]: () => jsonResponse(intentMemory),
  [`GET /api/intents/${intentId}/spec`]: () => jsonResponse(specBundle),
  [`GET /api/intents/${intentId}/spec/versions`]: () => jsonResponse(specVersionList),
  [`GET /api/intents/${intentId}/evidence`]: () => jsonResponse(acceptanceEvidence),
  [`GET /api/intents/${intentId}/plan`]: () => jsonResponse(planWithTasks),
  [`GET /api/intents/${intentId}/findings`]: () => jsonResponse({ items: [], nextCursor: null }),
  "GET /api/workflows": () => jsonResponse(workflowList),
  ...overrides,
})

const intakeFailure = "worktree is dirty: ?? _bmad-output/"

const failedIntakeStage = {
  id: "00000000-0000-4000-8000-000000000008",
  intentId,
  kind: "intake",
  status: "failed",
  attempt: 1,
  startedAt: "2026-01-02T00:00:00.000Z",
  finishedAt: "2026-01-02T00:02:00.000Z",
  error: intakeFailure,
}

const runningIntakeStage = {
  ...failedIntakeStage,
  id: "00000000-0000-4000-8000-000000000013",
  status: "running",
  startedAt: "2026-01-03T00:00:00.000Z",
  finishedAt: null,
  error: null,
}

const draftRoutes = (role: "owner" | "editor" | "viewer") => ({
  ...routes("draft"),
  "GET /api/me/context": () =>
    jsonResponse({
      ...meContext,
      projects: meContext.projects.map((project) =>
        project.key === "alpha" ? { ...project, role } : project,
      ),
    }),
  [`GET /api/intents/${intentId}/evidence`]: () =>
    jsonResponse({ ...buildEvidence, stages: [failedIntakeStage] }),
})

const STATUSES_WITHOUT_REWORK = [
  "clarifying",
  "specified",
  "critiqued",
  "planned",
  "building",
  "verifying",
] as const

describe("IntentShellPage", () => {
  it("renders the workspace header from the read models", async () => {
    await i18n.changeLanguage("ru")
    installApiMock(routes("clarifying"))
    renderApp(`/intents/${intentId}`)

    const heading = await screen.findByRole("heading", {
      name: "Хранить интенты",
      level: 1,
    })
    const header = heading.closest(".p-intent-header")
    expect(header, "the header wraps the title").not.toBeNull()

    expect(screen.getByRole("link", { name: "Намерения" })).toHaveAttribute("href", "/intents")
    expect(within(header as HTMLElement).getByText("Уточнение")).toBeInTheDocument()
    await waitFor(() => {
      expect(header?.querySelector("time")).toHaveAttribute("title", "В текущем состоянии")
    })
    expect(screen.getByRole("img", { name: /^Прогресс/ })).toBeInTheDocument()
    expect(document.querySelectorAll(".p-dot")).toHaveLength(10)
    expect(
      within(header as HTMLElement).getByText("Нужно хранить интенты и их историю."),
    ).toBeInTheDocument()
  })

  it("resolves the caller role from the me context without the project fan-out", async () => {
    await i18n.changeLanguage("ru")
    const fetchMock = installApiMock(routes("clarifying"))
    renderApp(`/intents/${intentId}`)

    expect(await screen.findByRole("heading", { name: "Хранить интенты", level: 1 })).toBeInTheDocument()

    const paths = fetchMock.mock.calls.map(([input]) => new URL(input.url, "http://localhost").pathname)
    expect(paths.filter((path) => path === "/api/me/context")).toHaveLength(1)
    expect(paths.filter((path) => path === "/api/projects")).toHaveLength(0)
    expect(paths.filter((path) => path.endsWith("/members"))).toHaveLength(0)
  })

  it("links the header action to the front office page", async () => {
    await i18n.changeLanguage("ru")
    installApiMock(routes("clarifying"))
    renderApp(`/intents/${intentId}`)

    await screen.findByRole("heading", { name: "Хранить интенты", level: 1 })
    const triggers = document.querySelectorAll("#front-office-trigger")
    expect(triggers).toHaveLength(1)
    expect(triggers[0]).toHaveAttribute("href", `/intents/${intentId}/office`)
  })

  it("changes the priority from the header and invalidates the list", async () => {
    await i18n.changeLanguage("ru")
    const bodies: unknown[] = []
    let saved: "normal" | "urgent" = "normal"
    let release: (response: Response) => void = () => undefined
    const pending = new Promise<Response>((resolve) => {
      release = resolve
    })
    installApiMock({
      ...routes("clarifying"),
      [`GET /api/intents/${intentId}`]: () =>
        jsonResponse({
          ...intentDetail,
          intent: { ...intentDetail.intent, priority: saved },
        }),
      [`PATCH /api/intents/${intentId}`]: async (request: Request) => {
        bodies.push(await request.json())
        saved = "urgent"
        return pending
      },
    })
    const userEventApi = userEvent.setup()
    const view = renderApp(`/intents/${intentId}`)
    const header = (await screen.findByRole("heading", { name: "Хранить интенты", level: 1 })).closest(
      ".p-intent-header",
    )
    const trigger = await screen.findByRole("button", { name: "Приоритет Обычный" })
    const invalidate = vi.spyOn(view.queryClient, "invalidateQueries")

    await userEventApi.click(trigger)
    await userEventApi.click(await screen.findByRole("option", { name: "Срочный" }))

    await waitFor(() => expect(bodies).toEqual([{ priority: "urgent" }]))
    expect(trigger).toBeDisabled()

    release(jsonResponse({ ...intentDetail.intent, priority: "urgent" }))

    expect(
      await screen.findByRole("button", { name: "Приоритет Срочный" }),
    ).toBeEnabled()
    expect(header?.querySelector(".p-intent-header__meta .badge--danger")?.textContent).toBe(
      "Срочный",
    )
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["intents"] })
  })

  it("keeps the old priority and shows the error when the change fails", async () => {
    await i18n.changeLanguage("ru")
    installApiMock({
      ...routes("clarifying"),
      [`PATCH /api/intents/${intentId}`]: () =>
        jsonResponse({ code: "FORBIDDEN", message: "denied" }, 403),
    })
    const userEventApi = userEvent.setup()
    renderApp(`/intents/${intentId}`)
    const trigger = await screen.findByRole("button", { name: "Приоритет Обычный" })

    await userEventApi.click(trigger)
    await userEventApi.click(await screen.findByRole("option", { name: "Срочный" }))

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Недостаточно прав для этого действия.",
    )
    expect(trigger).toHaveTextContent("Обычный")
    await waitFor(() => expect(trigger).toBeEnabled())
  })

  it("shows the priority to a viewer and the change control to an editor", async () => {
    await i18n.changeLanguage("ru")
    installApiMock(draftRoutes("viewer"))
    const viewer = renderApp(`/intents/${intentId}`)
    await screen.findByRole("heading", { name: "Хранить интенты", level: 1 })
    expect(screen.getByText("Обычный")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Приоритет Обычный" })).toBeNull()
    viewer.unmount()

    installApiMock(draftRoutes("editor"))
    renderApp(`/intents/${intentId}`)
    await screen.findByRole("heading", { name: "Хранить интенты", level: 1 })
    expect(
      await screen.findByRole("button", { name: "Приоритет Обычный" }),
    ).toBeInTheDocument()
  })

  it.each(STATUSES_WITHOUT_REWORK)("offers no rework while the intent is %s", async (status) => {
    await i18n.changeLanguage("ru")
    installApiMock(routes(status))
    renderApp(`/intents/${intentId}`)

    expect(await screen.findByRole("button", { name: "Отменить интент" })).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Отправить на доработку" })).toBeNull()
    expect(screen.queryByRole("button", { name: "Принять" })).toBeNull()
  })

  it("keeps rework and cancel available while the intent awaits acceptance", async () => {
    await i18n.changeLanguage("ru")
    let reworkBody: unknown = null
    let cancelCalls = 0
    installApiMock(
      routes("awaiting_acceptance", {
        [`POST /api/intents/${intentId}/rework`]: async (request: Request) => {
          reworkBody = await request.json()
          return jsonResponse(intentDetail)
        },
        [`POST /api/intents/${intentId}/cancel`]: () => {
          cancelCalls += 1
          return jsonResponse({ ...intentDetail.intent, status: "cancelled" })
        },
      }),
    )
    const userEventApi = userEvent.setup()
    renderApp(`/intents/${intentId}`)

    await userEventApi.click(
      await screen.findByRole("button", { name: "Отправить на доработку" }),
    )
    await userEventApi.type(screen.getByLabelText("Причина доработки"), "Исправить гейт")
    await userEventApi.click(screen.getByRole("button", { name: "Отправить на доработку" }))

    await waitFor(() => {
      expect(reworkBody).toEqual({ reason: "Исправить гейт", target: "build" })
    })

    await userEventApi.click(await screen.findByRole("button", { name: "Отменить интент" }))
    expect(
      await screen.findByText("Отменить интент? Действие необратимо."),
    ).toBeInTheDocument()
    await userEventApi.click(screen.getByRole("button", { name: "Да, отменить" }))
    await waitFor(() => {
      expect(cancelCalls).toBe(1)
    })
  })

  it("defers the update while the rework form has unsaved input", async () => {
    await i18n.changeLanguage("ru")
    installApiMock(routes("awaiting_acceptance"))
    const userEventApi = userEvent.setup()
    renderApp(`/intents/${intentId}`)

    await userEventApi.click(
      await screen.findByRole("button", { name: "Отправить на доработку" }),
    )
    await userEventApi.type(screen.getByLabelText("Причина доработки"), "Исправить гейт")

    const { manager, postMessage } = createWaitingUpdateManager()
    expect(await manager.requestUpdate()).toBe("deferred")
    expect(postMessage).not.toHaveBeenCalled()
  })

  it("shows the failed stage reason, retries intake and hides the reason once the new stage runs", async () => {
    await i18n.changeLanguage("ru")
    let retryPosted = false
    let evidenceFetches = 0
    const fetchMock = installApiMock({
      ...draftRoutes("editor"),
      [`GET /api/intents/${intentId}/evidence`]: () => {
        evidenceFetches += 1
        return jsonResponse({
          ...buildEvidence,
          stages: retryPosted ? [runningIntakeStage] : [failedIntakeStage],
        })
      },
      [`POST /api/intents/${intentId}/retry`]: () => {
        retryPosted = true
        return jsonResponse({ ...intentDetail.intent, status: "draft" })
      },
    })
    const userEventApi = userEvent.setup()
    renderApp(`/intents/${intentId}`)

    expect(await screen.findByRole("alert")).toHaveTextContent(intakeFailure)
    await waitFor(() => expect(evidenceFetches).toBeGreaterThanOrEqual(1))
    const fetchesBeforeRetry = evidenceFetches
    expect(screen.getByRole("alert")).toHaveTextContent(intakeFailure)

    await userEventApi.click(screen.getByRole("button", { name: "Повторить стадию" }))

    await waitFor(() => {
      expect(
        fetchMock.mock.calls.some(
          ([request]) =>
            request.method === "POST" &&
            new URL(request.url).pathname === `/api/intents/${intentId}/retry`,
        ),
      ).toBe(true)
    })
    await waitFor(() => expect(evidenceFetches).toBeGreaterThan(fetchesBeforeRetry))
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull())
  })

  it("hides the failure reason while an earlier stage is still running", async () => {
    await i18n.changeLanguage("ru")
    installApiMock({
      ...draftRoutes("editor"),
      [`GET /api/intents/${intentId}/evidence`]: () =>
        jsonResponse({
          ...buildEvidence,
          stages: [{ ...runningIntakeStage, startedAt: "2026-01-01T00:00:00.000Z" }, failedIntakeStage],
        }),
    })
    renderApp(`/intents/${intentId}`)

    expect(
      await screen.findByRole("heading", { name: "Хранить интенты", level: 1 }),
    ).toBeInTheDocument()
    expect(screen.queryByRole("alert")).toBeNull()
  })

  it("treats a dropped intent as terminal", async () => {
    await i18n.changeLanguage("ru")
    installApiMock(
      routes("dropped", {
        [`GET /api/intents/${intentId}/evidence`]: () =>
          jsonResponse({
            ...buildEvidence,
            stages: [failedIntakeStage],
          }),
      }),
    )
    renderApp(`/intents/${intentId}`)

    await screen.findByRole("heading", { name: "Хранить интенты", level: 1 })
    expect(screen.queryByRole("button", { name: "Отменить интент" })).toBeNull()
    expect(screen.queryByText("Почему интент не исполняется")).toBeNull()
    await waitFor(() => {
      expect(document.querySelector(".p-intent-header time")).toHaveAttribute(
        "title",
        "Завершено",
      )
    })
  })

  it("does not offer retry for a draft with no stage", async () => {
    await i18n.changeLanguage("ru")
    installApiMock(
      routes("draft", {
        [`GET /api/intents/${intentId}/evidence`]: () =>
          jsonResponse({ ...buildEvidence, stages: [] }),
      }),
    )
    renderApp(`/intents/${intentId}`)

    await screen.findByRole("heading", { name: "Хранить интенты", level: 1 })
    expect(await screen.findByRole("button", { name: "Отменить интент" })).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Повторить стадию" })).toBeNull()
  })

  it("hides the retry action from a viewer", async () => {
    await i18n.changeLanguage("ru")
    installApiMock(draftRoutes("viewer"))
    renderApp(`/intents/${intentId}`)

    expect(await screen.findByRole("alert")).toHaveTextContent(intakeFailure)
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Повторить стадию" })).toBeNull(),
    )
  })

  it("shows no failure reason for a terminal intent with a failed stage", async () => {
    await i18n.changeLanguage("ru")
    installApiMock({
      ...draftRoutes("editor"),
      [`GET /api/intents/${intentId}`]: () =>
        jsonResponse({ ...intentDetail, intent: { ...intentDetail.intent, status: "accepted" } }),
    })
    renderApp(`/intents/${intentId}`)

    expect(
      await screen.findByRole("heading", { name: "Хранить интенты", level: 1 }),
    ).toBeInTheDocument()
    expect(screen.queryByRole("alert")).toBeNull()
  })

  it("pauses a running intent and offers continue while it is paused", async () => {
    await i18n.changeLanguage("ru")
    let paused = false
    let pauseCalls = 0
    const pausedAt = "2026-01-02T00:00:00.000Z"
    installApiMock({
      ...routes("building"),
      [`GET /api/intents/${intentId}`]: () =>
        jsonResponse({
          ...intentDetail,
          intent: { ...intentDetail.intent, status: "building", pausedAt: paused ? pausedAt : null },
        }),
      [`POST /api/intents/${intentId}/pause`]: () => {
        pauseCalls += 1
        paused = true
        return jsonResponse({ ...intentDetail.intent, status: "building", pausedAt })
      },
    })
    const userEventApi = userEvent.setup()
    renderApp(`/intents/${intentId}`)

    const pauseButton = await screen.findByRole("button", { name: "Пауза" })
    expect(screen.getByRole("button", { name: "Отменить интент" })).toBeInTheDocument()
    expect(screen.queryByText("На паузе")).toBeNull()

    await userEventApi.click(pauseButton)

    await waitFor(() => expect(pauseCalls).toBe(1))
    expect(await screen.findByText("На паузе")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Пауза" })).toBeNull()
    expect(screen.getByRole("button", { name: "Продолжить" })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Отменить интент" })).toBeInTheDocument()
  })

  it("continues a paused intent and clears the paused badge", async () => {
    await i18n.changeLanguage("ru")
    let paused = true
    let resumeCalls = 0
    const pausedAt = "2026-01-02T00:00:00.000Z"
    installApiMock({
      ...routes("building"),
      [`GET /api/intents/${intentId}`]: () =>
        jsonResponse({
          ...intentDetail,
          intent: { ...intentDetail.intent, status: "building", pausedAt: paused ? pausedAt : null },
        }),
      [`POST /api/intents/${intentId}/resume`]: () => {
        resumeCalls += 1
        paused = false
        return jsonResponse({ ...intentDetail.intent, status: "building", pausedAt: null })
      },
    })
    const userEventApi = userEvent.setup()
    renderApp(`/intents/${intentId}`)

    expect(await screen.findByText("На паузе")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Пауза" })).toBeNull()
    await userEventApi.click(await screen.findByRole("button", { name: "Продолжить" }))

    await waitFor(() => expect(resumeCalls).toBe(1))
    await waitFor(() => expect(screen.queryByText("На паузе")).toBeNull())
    expect(await screen.findByRole("button", { name: "Пауза" })).toBeInTheDocument()
  })

  it("offers the stage retry for a failed latest stage outside a draft", async () => {
    await i18n.changeLanguage("ru")
    let retryCalls = 0
    installApiMock({
      ...routes("building"),
      [`GET /api/intents/${intentId}/evidence`]: () =>
        jsonResponse({
          ...buildEvidence,
          stages: [{ ...failedIntakeStage, kind: "build" }],
        }),
      [`POST /api/intents/${intentId}/retry`]: () => {
        retryCalls += 1
        return jsonResponse({ ...intentDetail.intent, status: "building" })
      },
    })
    const userEventApi = userEvent.setup()
    renderApp(`/intents/${intentId}`)

    const retry = await screen.findByRole("button", { name: "Повторить стадию" })
    expect(screen.getByRole("button", { name: "Отменить интент" })).toBeInTheDocument()
    await userEventApi.click(retry)
    await waitFor(() => expect(retryCalls).toBe(1))
  })

  it("shows the paused state to a viewer but none of the three mutations", async () => {
    await i18n.changeLanguage("ru")
    installApiMock({
      ...draftRoutes("viewer"),
      [`GET /api/intents/${intentId}`]: () =>
        jsonResponse({
          ...intentDetail,
          intent: {
            ...intentDetail.intent,
            status: "building",
            pausedAt: "2026-01-02T00:00:00.000Z",
          },
        }),
    })
    renderApp(`/intents/${intentId}`)

    expect(await screen.findByText("На паузе")).toBeInTheDocument()
    await waitFor(() => {
      expect(screen.queryByRole("button", { name: "Пауза" })).toBeNull()
      expect(screen.queryByRole("button", { name: "Продолжить" })).toBeNull()
      expect(screen.queryByRole("button", { name: "Повторить стадию" })).toBeNull()
      expect(screen.queryByRole("button", { name: "Отменить интент" })).toBeNull()
    })
  })
})
