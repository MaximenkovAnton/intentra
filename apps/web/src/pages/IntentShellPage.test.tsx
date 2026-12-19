import { act, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { beforeEach, describe, expect, it, vi } from "vitest"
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
  projectId,
  queueView,
  runnerGroupList,
  runnerList,
  scopeEscalation,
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

const awaitingDetail = {
  ...intentDetail,
  intent: { ...intentDetail.intent, status: "awaiting_acceptance" as const },
  openEscalations: [],
}

const acceptedIntent = {
  ...intentDetail.intent,
  status: "accepted" as const,
  acceptedAt: "2026-01-01T00:02:00.000Z",
}

const lintGate = { criterion: "lint", status: "pass" as const, durationMs: 12_000, exitCode: 0 }
const testsGate = { criterion: "tests", status: "fail" as const, durationMs: 42_000, exitCode: 1 }

const projectGatesJob = (
  id: string,
  taskId: string,
  gate: { criterion: string; status: "pass" | "fail"; durationMs: number; exitCode: number },
) => ({
  ...(acceptanceEvidence.jobs[0] as (typeof acceptanceEvidence.jobs)[number]),
  id,
  payload: { kind: "verify", taskId },
  result: { report: { gates: [gate], claims: [], dodRows: [] } },
})

const projectGatesEvidence = {
  ...acceptanceEvidence,
  gates: [lintGate, testsGate],
  jobs: [
    projectGatesJob("00000000-0000-4000-8000-000000000061", "web-ui", lintGate),
    projectGatesJob("00000000-0000-4000-8000-000000000062", "beta-task", testsGate),
  ],
}

const betaProjectId = "00000000-0000-4000-8000-000000000012"

const apiProjectGatesEvidence = {
  ...acceptanceEvidence,
  acceptance: {
    ...acceptanceEvidence.acceptance,
    requirements: acceptanceEvidence.acceptance.requirements.map((requirement) => ({
      ...requirement,
      projectIds: requirement.acId === "AC-1" ? [betaProjectId, projectId] : [projectId],
      projectKeys: requirement.acId === "AC-1" ? ["beta", "alpha"] : ["alpha"],
    })),
  },
  gates: [
    { ...lintGate, projectId: betaProjectId, projectKey: "beta" },
    { ...testsGate, projectId: betaProjectId, projectKey: "beta" },
  ],
  jobs: [
    projectGatesJob("00000000-0000-4000-8000-000000000061", "web-ui", lintGate),
    projectGatesJob("00000000-0000-4000-8000-000000000062", "beta-task", testsGate),
  ],
}

const headerOf = async (title: string): Promise<HTMLElement> => {
  const heading = await screen.findByRole("heading", { name: title, level: 1 })
  const header = heading.closest(".p-intent-header")
  if (header === null) throw new Error("the intent header is absent")
  return header as HTMLElement
}

describe("IntentShellPage", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("ru")
  })

  it("renders the statement, header participants, conversation, batch card, aside and grouped summaries", async () => {
    installApiMock(intentRoutes())
    const user = userEvent.setup()
    renderApp(`/intents/${intentId}`)

    const heading = await screen.findByRole("heading", { name: "Хранить интенты", level: 1 })
    const header = heading.closest(".p-intent-header")
    if (header === null) throw new Error("the intent header is absent")

    expect(document.querySelectorAll("h1")).toHaveLength(1)
    expect(
      await within(header as HTMLElement).findByRole("link", { name: "Платформа" }),
    ).toHaveAttribute("href", "/work?workspace=platform")
    expect(within(header as HTMLElement).queryByRole("button", { name: "alpha" })).toBeNull()
    expect(within(header as HTMLElement).getByText("alpha")).toBeInTheDocument()
    expect(within(header as HTMLElement).getByText("beta")).toBeInTheDocument()
    expect(within(header as HTMLElement).getByText("Высокий")).toBeInTheDocument()
    const participants = within(header as HTMLElement).getByLabelText("Участники")
    expect(participants).toHaveTextContent("Ada Lovelace")
    expect(participants).toHaveTextContent("Grace Hopper")

    const statement = screen.getByRole("region", { name: "Намерение" })
    expect(within(statement).getByText("Нужно хранить интенты и их историю.")).toBeInTheDocument()
    expect(within(statement).getByText("Ada Lovelace")).toBeInTheDocument()
    expect(within(statement).getByText(/^создан /)).toBeInTheDocument()

    for (const name of ["Вопросы", "План", "Проверки", "Приёмка", "Сейчас"]) {
      expect(await screen.findByRole("heading", { name }), name).toBeInTheDocument()
    }
    expect(await screen.findByRole("heading", { name: "alpha", level: 3 })).toBeInTheDocument()
    expect(screen.getByRole("heading", { name: "beta", level: 3 })).toBeInTheDocument()
    expect(await screen.findByText("alpha · проверки пройдены")).toBeInTheDocument()
    expect(
      statement.compareDocumentPosition(screen.getByRole("heading", { name: "Вопросы" })) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()

    const summary = screen.getByText("Обсуждение")
    const conversation = summary.closest("details")
    expect(conversation).not.toBeNull()
    expect(conversation).not.toHaveAttribute("open")
    expect(within(conversation as HTMLElement).getByText(/2 сообщения/)).toBeInTheDocument()
    await user.click(summary)
    expect(await screen.findByText("первое сообщение")).toBeInTheDocument()

    const timeline = document.querySelector(".p-intent-timeline")
    const aside = document.querySelector(".p-intent-now")
    const composer = conversation?.querySelector(".p-intent-composer")
    const acceptance = document.getElementById("intent-acceptance-summary")
    expect(composer).not.toBeNull()
    expect(acceptance).not.toBeNull()
    expect(conversation?.contains(composer as Node)).toBe(true)
    expect(
      (composer as Node).compareDocumentPosition(acceptance as Node) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    expect(aside).not.toBeNull()
    expect(timeline).not.toBeNull()
    expect(
      (aside as HTMLElement).compareDocumentPosition(timeline as Node) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    expect(screen.getByRole("textbox", { name: "Сообщение" })).toHaveAttribute(
      "placeholder",
      "Уточните интент или ответьте ассистенту.",
    )

    const banner = screen
      .getByText("2 вопроса ждут ответа. Ответьте на всё одной отправкой.")
      .closest(".p-banner")
    expect(banner).toHaveClass("p-banner--warning")
    expect(banner?.querySelector("svg")).not.toBeNull()
    expect(screen.getByRole("button", { name: "К вопросам" })).toBeInTheDocument()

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

  it("renders the header status as a dot plus the status word", async () => {
    installApiMock(intentRoutes())
    renderApp(`/intents/${intentId}`)
    const header = await headerOf("Хранить интенты")
    const status = header.querySelector(".badge-row")

    expect(status).not.toBeNull()
    expect(status?.querySelector(".p-dot")).not.toBeNull()
    expect(status?.textContent).toContain("Уточнение")
    expect(status?.querySelector(".badge")).toBeNull()
  })

  it("shows the state primary action in the header, the Now card and the sticky action", async () => {
    installApiMock(intentRoutes())
    const scrollIntoView = vi.fn()
    const original = Element.prototype.scrollIntoView
    Element.prototype.scrollIntoView = scrollIntoView
    try {
      const user = userEvent.setup()
      renderApp(`/intents/${intentId}`)
      const header = await headerOf("Хранить интенты")
      const now = document.querySelector(".p-intent-now")
      const sticky = document.querySelector(".p-intent-sticky")
      if (now === null || sticky === null) {
        throw new Error("the Now card or the sticky action is absent")
      }

      const headerPrimary = await within(header).findByRole("button", { name: "Ответить" })
      expect(
        within(header)
          .getAllByRole("button")
          .filter((button) => button.classList.contains("p-button--primary")),
      ).toHaveLength(1)
      expect(
        await within(now as HTMLElement).findByRole("button", { name: "Ответить" }),
      ).toBeInTheDocument()
      expect(
        await within(sticky as HTMLElement).findByRole("button", { name: "Ответить" }),
      ).toBeInTheDocument()
      expect(within(sticky as HTMLElement).getByRole("button", { name: "Детали" })).toBeInTheDocument()

      await user.click(headerPrimary)
      expect(screen.getByRole("heading", { name: "Вопросы" })).toHaveFocus()
      expect(scrollIntoView).toHaveBeenCalled()
    } finally {
      Element.prototype.scrollIntoView = original
    }
  })

  it("keeps accept behind the confirmation dialog with the consequence, summary and safe focus", async () => {
    const fetchMock = installApiMock(
      intentRoutes({
        [`GET /api/intents/${intentId}`]: () => jsonResponse(awaitingDetail),
        [`POST /api/intents/${intentId}/accept`]: () => jsonResponse(acceptedIntent),
      }),
    )
    const user = userEvent.setup()
    renderApp(`/intents/${intentId}`)
    const header = await headerOf("Хранить интенты")
    const now = document.querySelector(".p-intent-now")
    const sticky = document.querySelector(".p-intent-sticky")
    if (now === null || sticky === null) {
      throw new Error("the Now card or the sticky action is absent")
    }
    const acceptPosts = () =>
      fetchMock.mock.calls.filter(
        ([request]) =>
          request.method === "POST" &&
          new URL(request.url, "http://localhost").pathname ===
            `/api/intents/${intentId}/accept`,
      )

    expect(await within(header).findByRole("button", { name: "Принять" })).toBeInTheDocument()
    expect(
      await within(now as HTMLElement).findByRole("button", { name: "Принять" }),
    ).toBeInTheDocument()
    expect(
      await within(sticky as HTMLElement).findByRole("button", { name: "Принять" }),
    ).toBeInTheDocument()

    await user.click(within(header).getByRole("button", { name: "Принять" }))
    let dialog = await screen.findByRole("dialog", { name: "Принять результат?" })
    expect(within(dialog).getByText(/Эпизод запишется в память проекта/)).toBeInTheDocument()
    expect(within(dialog).getByText(/ветка intentra\/web-ui останется на раннере/)).toBeInTheDocument()
    expect(within(dialog).getByText(/1 файл · 1 из 1 проверок пройдено/)).toBeInTheDocument()
    const safe = within(dialog).getByRole("button", { name: "Не сейчас" })
    await waitFor(() => expect(safe).toHaveFocus())
    expect(acceptPosts()).toHaveLength(0)

    await user.click(safe)
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Принять результат?" })).toBeNull(),
    )
    expect(acceptPosts()).toHaveLength(0)

    await user.click(within(now as HTMLElement).getByRole("button", { name: "Принять" }))
    dialog = await screen.findByRole("dialog", { name: "Принять результат?" })
    await user.click(within(dialog).getByRole("button", { name: "Принять результат" }))
    await waitFor(() => expect(acceptPosts()).toHaveLength(1))
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Принять результат?" })).toBeNull(),
    )
  })

  it("opens the same accept dialog from the acceptance panel", async () => {
    const fetchMock = installApiMock(
      intentRoutes({
        [`GET /api/intents/${intentId}`]: () => jsonResponse(awaitingDetail),
        [`POST /api/intents/${intentId}/accept`]: () => jsonResponse(acceptedIntent),
      }),
    )
    const user = userEvent.setup()
    renderApp(`/intents/${intentId}?panel=acceptance`)
    const panel = await screen.findByRole("dialog", { name: "Приёмка" })
    await user.click(await within(panel).findByRole("button", { name: "Принять" }))
    const dialog = await screen.findByRole("dialog", { name: "Принять результат?" })
    expect(within(dialog).getByText(/Эпизод запишется в память проекта/)).toBeInTheDocument()
    const acceptPosts = () =>
      fetchMock.mock.calls.filter(
        ([request]) =>
          request.method === "POST" &&
          new URL(request.url, "http://localhost").pathname ===
            `/api/intents/${intentId}/accept`,
      )
    expect(acceptPosts()).toHaveLength(0)
    await user.click(within(dialog).getByRole("button", { name: "Принять результат" }))
    await waitFor(() => expect(acceptPosts()).toHaveLength(1))
  })

  it("keeps the accept error visible in the dialog", async () => {
    installApiMock(
      intentRoutes({
        [`GET /api/intents/${intentId}`]: () => jsonResponse(awaitingDetail),
        [`POST /api/intents/${intentId}/accept`]: () =>
          jsonResponse({ code: "CONFLICT", message: "Already accepted" }, 409),
      }),
    )
    const user = userEvent.setup()
    renderApp(`/intents/${intentId}`)
    const header = await headerOf("Хранить интенты")
    await user.click(await within(header).findByRole("button", { name: "Принять" }))
    const dialog = await screen.findByRole("dialog", { name: "Принять результат?" })
    await user.click(within(dialog).getByRole("button", { name: "Принять результат" }))
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Данные уже существуют или конфликтуют с текущим состоянием.",
    )
    expect(screen.getByRole("dialog", { name: "Принять результат?" })).toBeInTheDocument()
  })

  it("shows what is happening, the lane promise and panel links in the Now card", async () => {
    installApiMock(intentRoutes())
    renderApp(`/intents/${intentId}`)
    await headerOf("Хранить интенты")
    const now = document.querySelector(".p-intent-now")
    if (now === null) throw new Error("the Now card is absent")
    const card = now as HTMLElement

    expect(within(card).getByText("Ассистент ждёт ответа на вопросы.")).toBeInTheDocument()
    expect(await within(card).findByText("Дальше: Проверка")).toBeInTheDocument()
    expect(await within(card).findByText("Alpha")).toBeInTheDocument()
    expect(await within(card).findByText("Web UI")).toBeInTheDocument()
    expect(await within(card).findByText("1-й · Ждёт свободный слот")).toBeInTheDocument()
    expect(
      within(card).getByText("Ответы и запуск идут вне очереди, когда есть резерв."),
    ).toBeInTheDocument()
    expect(within(card).getByRole("link", { name: "Спецификация" })).toHaveAttribute(
      "href",
      `/intents/${intentId}?panel=spec`,
    )
    expect(within(card).getByRole("link", { name: "План" })).toHaveAttribute(
      "href",
      `/intents/${intentId}?panel=plan`,
    )
    expect(within(card).getByRole("link", { name: "Приёмка" })).toHaveAttribute(
      "href",
      `/intents/${intentId}?panel=acceptance`,
    )
  })

  it("pluralizes the reply banner count and uses the warning banner", async () => {
    installApiMock(
      intentRoutes({
        [`GET /api/intents/${intentId}`]: () =>
          jsonResponse({ ...intentDetail, openEscalations: [scopeEscalation] }),
      }),
    )
    renderApp(`/intents/${intentId}`)
    expect(
      await screen.findByText("1 вопрос ждёт ответа. Ответьте на всё одной отправкой."),
    ).toBeInTheDocument()
    const banner = screen.getByText(/1 вопрос ждёт/).closest(".p-banner")
    expect(banner).toHaveClass("p-banner--warning")
    expect(banner?.querySelector("svg")).not.toBeNull()
  })

  it("renders the spec panel with project-grouped criteria, the DoD block and no raw keys", async () => {
    installApiMock(intentRoutes())
    renderApp(`/intents/${intentId}?panel=spec`)
    const panel = await screen.findByRole("dialog", { name: "Спецификация" })

    expect(
      await within(panel).findByRole("heading", { name: "Проверка спецификации" }),
    ).toBeInTheDocument()
    expect(within(panel).getByRole("heading", { name: "Что должно быть готово" })).toBeInTheDocument()
    expect(within(panel).queryByText("intent.spec.checkTitle")).toBeNull()
    expect(within(panel).queryByText("intent.findings.empty")).toBeNull()
    expect(within(panel).getByText("Находок нет.")).toBeInTheDocument()
    expect(within(panel).getAllByText("src/intents.test.ts").length).toBeGreaterThan(0)
    expect(within(panel).getByText("pnpm test")).toBeInTheDocument()

    const alpha = await within(panel).findByRole("heading", { name: "alpha", level: 5 })
    const beta = within(panel).getByRole("heading", { name: "beta", level: 5 })
    const alphaGroup = alpha.closest(".p-acceptance__group")
    const betaGroup = beta.closest(".p-acceptance__group")
    expect(within(alphaGroup as HTMLElement).getByText("AC-1")).toBeInTheDocument()
    expect(within(betaGroup as HTMLElement).getByText("AC-2")).toBeInTheDocument()
  })

  it("groups acceptance criteria and changed files by project with a summary", async () => {
    installApiMock(intentRoutes())
    renderApp(`/intents/${intentId}?panel=acceptance`)
    const panel = await screen.findByRole("dialog", { name: "Приёмка" })

    expect(await within(panel).findByText("Готовы проекты")).toBeInTheDocument()
    expect(within(panel).getByText("Файлы")).toBeInTheDocument()
    const file = await within(panel).findByText("apps/web/src/App.tsx")
    const fileGroup = file.closest(".p-acceptance__group")
    expect(
      within(fileGroup as HTMLElement).getByRole("heading", { name: "alpha", level: 5 }),
    ).toBeInTheDocument()
    const criterion = await within(panel).findByText("Интент создаётся и хранится.")
    const criteriaGroup = criterion.closest(".p-acceptance__group")
    expect(
      within(criteriaGroup as HTMLElement).getByRole("heading", { name: "alpha", level: 5 }),
    ).toBeInTheDocument()
    expect(await within(panel).findByText("Проверки по проектам")).toBeInTheDocument()
  })

  it("shows per-project progress and checks in the plan and execution panels", async () => {
    installApiMock(intentRoutes())
    const planView = renderApp(`/intents/${intentId}?panel=plan`)
    let panel = await screen.findByRole("dialog", { name: "План" })
    expect(await within(panel).findByText("1 из 1 задач готово")).toBeInTheDocument()
    expect(within(panel).getByText("0 из 1 задач готово")).toBeInTheDocument()
    expect(within(panel).getAllByText(/проверки пройдены/).length).toBeGreaterThan(0)
    planView.unmount()

    installApiMock(intentRoutes())
    renderApp(`/intents/${intentId}?panel=execution`)
    panel = await screen.findByRole("dialog", { name: "Исполнение" })
    expect(
      await within(panel).findByText("Задачи и шаги по проектам; статусы ведёт система."),
    ).toBeInTheDocument()
    expect(await within(panel).findByText("1 из 1 задач готово")).toBeInTheDocument()
    expect(within(panel).getByText("0 из 1 задач готово")).toBeInTheDocument()
    expect(within(panel).getByText("Шаги берутся из задач интента.")).toBeInTheDocument()
  })

  it("groups checks and jobs by project and formats job timestamps", async () => {
    installApiMock(intentRoutes())
    renderApp(`/intents/${intentId}?panel=checks`)
    const panel = await screen.findByRole("dialog", { name: "Проверки" })

    const jobsHeading = await within(panel).findByRole("heading", { name: "Работы" })
    const jobsSection = jobsHeading.closest("section")
    if (jobsSection === null) throw new Error("the checks jobs section is absent")
    expect(
      await within(jobsSection as HTMLElement).findByRole("heading", { name: "alpha", level: 5 }),
    ).toBeInTheDocument()
    const times = (jobsSection as HTMLElement).querySelectorAll("time")
    expect(times.length).toBeGreaterThan(0)
    expect(times[0]?.getAttribute("datetime")).toBe("2026-01-01T00:00:00.000Z")
    expect(times[0]?.textContent).not.toContain("2026-01-01T00:00:00.000Z")
    expect(within(panel).queryByText("00000000")).toBeNull()
    expect(within(panel).queryByText("2026-01-01T00:00:00.000Z")).toBeNull()
    const fallback = await within(panel).findByRole("heading", {
      name: "Общие проверки",
      level: 5,
    })
    const fallbackGroup = fallback.closest(".p-acceptance__group")
    expect(within(fallbackGroup as HTMLElement).getByText("tests")).toBeInTheDocument()
  })

  it("shows the acceptance-ready branch in the Now card", async () => {
    installApiMock(
      intentRoutes({
        [`GET /api/intents/${intentId}`]: () => jsonResponse(awaitingDetail),
      }),
    )
    renderApp(`/intents/${intentId}`)
    await headerOf("Хранить интенты")
    const now = document.querySelector(".p-intent-now")
    if (now === null) throw new Error("the Now card is absent")
    expect(
      await within(now as HTMLElement).findByText(
        "Проверки завершены, результат ждёт приёмки.",
      ),
    ).toBeInTheDocument()
  })

  it("adds the secondary lifecycle actions and cancel/drop to the Details sheet", async () => {
    const fetchMock = installApiMock(
      intentRoutes({
        [`POST /api/intents/${intentId}/pause`]: () => jsonResponse(intentDetail.intent),
      }),
    )
    const user = userEvent.setup()
    renderApp(`/intents/${intentId}`)
    await headerOf("Хранить интенты")

    await user.click(screen.getAllByRole("button", { name: "Детали" })[0]!)
    let details = await screen.findByRole("dialog", { name: "Детали" })
    expect(within(details).getByRole("heading", { name: "Действия" })).toBeInTheDocument()
    expect(within(details).queryByRole("button", { name: "Ответить" })).toBeNull()
    expect(within(details).getByRole("button", { name: "Пауза" })).toBeInTheDocument()
    expect(within(details).getByRole("button", { name: "Отменить интент" })).toBeInTheDocument()
    expect(within(details).getByRole("button", { name: "Удалить" })).toBeInTheDocument()

    await user.click(within(details).getByRole("button", { name: "Пауза" }))
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(
          ([request]) =>
            request.method === "POST" &&
            new URL(request.url, "http://localhost").pathname ===
              `/api/intents/${intentId}/pause`,
        ),
      ).toBe(true),
    )
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Детали" })).toBeNull())

    await user.click(screen.getAllByRole("button", { name: "Детали" })[0]!)
    details = await screen.findByRole("dialog", { name: "Детали" })
    await user.click(within(details).getByRole("button", { name: "Отменить интент" }))
    expect(
      await screen.findByRole("dialog", { name: "Отменить интент? Действие необратимо." }),
    ).toBeInTheDocument()
    expect(screen.queryByRole("dialog", { name: "Детали" })).toBeNull()
  })

  it("keeps the composer inside the timeline and orders timeline and aside by breakpoint without CSS order", async () => {
    const media = vi.spyOn(window, "matchMedia").mockImplementation(
      (query: string) =>
        ({
          matches: query.includes("min-width: 1200px"),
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
      installApiMock(intentRoutes())
      renderApp(`/intents/${intentId}`)
      await headerOf("Хранить интенты")
      await waitFor(() => {
        expect(document.querySelector(".p-intent-conversation .p-intent-composer")).not.toBeNull()
      })
      const timeline = document.querySelector(".p-intent-timeline")
      const aside = document.querySelector(".p-intent-now")
      const composer = document.querySelector(".p-intent-conversation .p-intent-composer")
      if (timeline === null || aside === null || composer === null) {
        throw new Error("the intent layout blocks are absent")
      }
      expect(timeline.contains(composer)).toBe(true)
      expect(
        timeline.compareDocumentPosition(aside) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy()
      expect(
        composer.compareDocumentPosition(aside) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy()
    } finally {
      media.mockRestore()
    }
  })

  it("hides every accept path when findings fail to load", async () => {
    installApiMock(
      intentRoutes({
        [`GET /api/intents/${intentId}`]: () => jsonResponse(awaitingDetail),
        [`GET /api/intents/${intentId}/findings`]: () =>
          jsonResponse({ code: "INTERNAL", message: "boom" }, 500),
      }),
    )
    renderApp(`/intents/${intentId}`)
    const header = await headerOf("Хранить интенты")
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Не удалось выполнить запрос. Попробуйте ещё раз.",
    )
    expect(within(header).queryByRole("button", { name: "Принять" })).toBeNull()
    const now = document.querySelector(".p-intent-now")
    const sticky = document.querySelector(".p-intent-sticky")
    if (now === null || sticky === null) throw new Error("the Now card or sticky action is absent")
    expect(within(now as HTMLElement).queryByRole("button", { name: "Принять" })).toBeNull()
    expect(within(sticky as HTMLElement).queryByRole("button", { name: "Принять" })).toBeNull()
    expect(screen.queryByRole("dialog")).toBeNull()
  })

  it("shows an empty line when acceptance has no project checks", async () => {
    installApiMock(
      intentRoutes({
        [`GET /api/intents/${intentId}/evidence`]: () =>
          jsonResponse({
            ...acceptanceEvidence,
            acceptance: { ...acceptanceEvidence.acceptance, projects: [] },
          }),
      }),
    )
    renderApp(`/intents/${intentId}?panel=acceptance`)
    const panel = await screen.findByRole("dialog", { name: "Приёмка" })
    expect(
      await within(panel).findByRole("heading", { name: "Проверки по проектам" }),
    ).toBeInTheDocument()
    expect(within(panel).getByText("Проверок пока нет.")).toBeInTheDocument()
  })

  it("groups gates by project from verify reports and keeps a fallback", async () => {
    installApiMock(
      intentRoutes({
        [`GET /api/intents/${intentId}/evidence`]: () => jsonResponse(projectGatesEvidence),
      }),
    )
    const checksView = renderApp(`/intents/${intentId}?panel=checks`)
    let panel = await screen.findByRole("dialog", { name: "Проверки" })
    const gatesHeading = await within(panel).findByRole("heading", { name: "Проверки", level: 4 })
    const gatesSection = gatesHeading.closest("section")
    if (gatesSection === null) throw new Error("the checks gates section is absent")
    expect(
      await within(gatesSection as HTMLElement).findByRole("heading", { name: "alpha", level: 5 }),
    ).toBeInTheDocument()
    expect(within(gatesSection as HTMLElement).getByRole("heading", { name: "beta", level: 5 })).toBeInTheDocument()
    expect(
      within(gatesSection as HTMLElement).queryByRole("heading", { name: "Общие проверки", level: 5 }),
    ).toBeNull()
    const lint = within(gatesSection as HTMLElement).getByText("lint")
    expect(
      within(lint.closest(".p-acceptance__group") as HTMLElement).getByRole("heading", {
        name: "alpha",
        level: 5,
      }),
    ).toBeInTheDocument()
    const tests = within(gatesSection as HTMLElement).getByText("tests")
    expect(
      within(tests.closest(".p-acceptance__group") as HTMLElement).getByRole("heading", {
        name: "beta",
        level: 5,
      }),
    ).toBeInTheDocument()
    checksView.unmount()

    installApiMock(
      intentRoutes({
        [`GET /api/intents/${intentId}/evidence`]: () => jsonResponse(projectGatesEvidence),
      }),
    )
    renderApp(`/intents/${intentId}?panel=acceptance`)
    panel = await screen.findByRole("dialog", { name: "Приёмка" })
    const acceptanceGates = await within(panel).findByRole("heading", { name: "Проверки", level: 4 })
    const acceptanceSection = acceptanceGates.closest("section")
    if (acceptanceSection === null) throw new Error("the acceptance gates section is absent")
    expect(
      await within(acceptanceSection as HTMLElement).findByRole("heading", {
        name: "alpha",
        level: 5,
      }),
    ).toBeInTheDocument()
    expect(
      within(acceptanceSection as HTMLElement).getByRole("heading", { name: "beta", level: 5 }),
    ).toBeInTheDocument()
    const acceptanceTests = within(acceptanceSection as HTMLElement).getByText("tests")
    expect(
      within(acceptanceTests.closest(".p-acceptance__group") as HTMLElement).getByRole("heading", {
        name: "beta",
        level: 5,
      }),
    ).toBeInTheDocument()
  })

  it("uses the API project fields before the fallback grouping for criteria and gates", async () => {
    installApiMock(
      intentRoutes({
        [`GET /api/intents/${intentId}/evidence`]: () => jsonResponse(apiProjectGatesEvidence),
      }),
    )
    const checksView = renderApp(`/intents/${intentId}?panel=checks`)
    const checksPanel = await screen.findByRole("dialog", { name: "Проверки" })
    const gatesHeading = await within(checksPanel).findByRole("heading", {
      name: "Проверки",
      level: 4,
    })
    const gatesSection = gatesHeading.closest("section")
    if (gatesSection === null) throw new Error("the checks gates section is absent")
    expect(
      await within(gatesSection as HTMLElement).findByRole("heading", { name: "beta", level: 5 }),
    ).toBeInTheDocument()
    expect(
      within(gatesSection as HTMLElement).queryByRole("heading", { name: "alpha", level: 5 }),
    ).toBeNull()
    expect(within(gatesSection as HTMLElement).getByText("lint")).toBeInTheDocument()
    expect(within(gatesSection as HTMLElement).getByText("tests")).toBeInTheDocument()
    checksView.unmount()

    installApiMock(
      intentRoutes({
        [`GET /api/intents/${intentId}/evidence`]: () => jsonResponse(apiProjectGatesEvidence),
      }),
    )
    renderApp(`/intents/${intentId}?panel=acceptance`)
    const acceptancePanel = await screen.findByRole("dialog", { name: "Приёмка" })
    const criteriaHeading = await within(acceptancePanel).findByRole("heading", {
      name: "Критерии приёмки",
      level: 4,
    })
    const criteriaSection = criteriaHeading.closest("section")
    if (criteriaSection === null) throw new Error("the acceptance criteria section is absent")
    expect(
      await within(criteriaSection as HTMLElement).findByRole("heading", {
        name: "beta",
        level: 5,
      }),
    ).toBeInTheDocument()
    expect(
      within(criteriaSection as HTMLElement).getByRole("heading", { name: "alpha", level: 5 }),
    ).toBeInTheDocument()
    expect(
      within(criteriaSection as HTMLElement).getAllByText("Интент создаётся и хранится."),
    ).toHaveLength(2)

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
    expect(screen.getAllByRole("button", { name: "Начать" })).toHaveLength(1)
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
    expect(within(aside).getAllByText("Исполнение").length).toBeGreaterThan(0)
    expect(screen.queryByRole("button", { name: "Начать" })).toBeNull()
  })

  it("renders the viewer screen without mutation controls", async () => {
    const fetchMock = installApiMock(
      intentRoutes({ "GET /api/me/context": () => jsonResponse(viewerContext()) }),
    )
    const user = userEvent.setup()
    renderApp(`/intents/${intentId}`)

    const header = await headerOf("Хранить интенты")
    const priority = header.querySelector(".p-priority-readonly")
    expect(priority).not.toBeNull()
    expect(priority?.querySelector(".p-priority-icon")).not.toBeNull()
    expect(priority?.textContent).toContain("Высокий")
    expect(priority).toHaveAttribute("aria-label", "Приоритет: Высокий")
    expect(priority).not.toHaveAttribute("aria-label", expect.stringContaining("Нажмите"))
    expect(priority?.querySelector(".p-dot")).toBeNull()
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

    await user.click(screen.getAllByRole("button", { name: "Детали" })[0]!)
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
