import { screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"
import { i18n } from "../i18n"
import type { RouteHandler } from "../test/apiMock"
import { installApiMock, jsonResponse } from "../test/apiMock"
import {
  emptyEvidence,
  finding,
  findingsList,
  intentDetail,
  intentId,
  meContext,
  planWithTasks,
  researchTaskEvidence,
  researchTaskId,
  researchTaskPlan,
  taskEvidence,
  user,
  workflowList,
} from "../test/fixtures"
import { renderApp } from "../test/render"

const baseRoutes = (overrides: Record<string, RouteHandler> = {}) => ({
  "GET /api/auth/me": () => jsonResponse(user),
  "GET /api/me/context": () => jsonResponse(meContext),
  [`GET /api/intents/${intentId}`]: () => jsonResponse(intentDetail),
  [`GET /api/intents/${intentId}/plan`]: () => jsonResponse(planWithTasks),
  [`GET /api/intents/${intentId}/evidence`]: () => jsonResponse(taskEvidence),
  [`GET /api/intents/${intentId}/findings`]: () => jsonResponse(findingsList),
  "GET /api/workflows": () => jsonResponse(workflowList),
  ...overrides,
})

const rowOf = (text: string): HTMLElement => {
  const row = screen.getByText(text).closest(".p-intent-row")
  if (!(row instanceof HTMLElement)) throw new Error(`row around ${text} is missing`)
  return row
}

describe("IntentTaskPage", () => {
  it("renders the task page from the plan", async () => {
    await i18n.changeLanguage("ru")
    installApiMock(baseRoutes())
    renderApp(`/intents/${intentId}/tasks/web-ui`)

    expect(
      await screen.findByRole("heading", { name: "Web UI", level: 1 }),
    ).toBeInTheDocument()
    const crumbs = screen.getByRole("navigation", { name: "Хлебные крошки" })
    expect(within(crumbs).getByRole("link", { name: "Намерения" })).toHaveAttribute(
      "href",
      "/intents",
    )
    expect(within(crumbs).getByRole("link", { name: "Хранить интенты" })).toHaveAttribute(
      "href",
      `/intents/${intentId}`,
    )
    expect(within(crumbs).getByRole("link", { name: "Исполнение" })).toHaveAttribute(
      "href",
      `/intents/${intentId}/execution`,
    )
    expect(crumbs.querySelector('[aria-current="page"]')).toHaveTextContent("Web UI")
    expect(screen.getByText("Пайплайн: Доставка фичи")).toHaveClass("badge")
    expect(screen.getByRole("link", { name: "К исполнению" })).toHaveAttribute(
      "href",
      `/intents/${intentId}/execution`,
    )
  })

  it("shows an honest not-found for an unknown task", async () => {
    await i18n.changeLanguage("ru")
    installApiMock(baseRoutes())
    renderApp(`/intents/${intentId}/tasks/unknown-task`)

    expect(
      await screen.findByRole("heading", { name: "Задача не найдена", level: 1 }),
    ).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "К исполнению" })).toHaveAttribute(
      "href",
      `/intents/${intentId}/execution`,
    )
  })

  it("builds the workflow steps from the task's jobs", async () => {
    await i18n.changeLanguage("ru")
    installApiMock(
      baseRoutes({
        [`GET /api/intents/${intentId}/evidence`]: () => jsonResponse(taskEvidence),
      }),
    )
    renderApp(`/intents/${intentId}/tasks/web-ui`)

    expect(await screen.findByText("Сборка")).toBeInTheDocument()
    const review = screen.getByText("Ревью")
    expect(review).toBeInTheDocument()
    for (const stage of ["Спека", "Критик", "План"]) {
      expect(screen.queryByText(stage)).toBeNull()
    }

    const build = screen.getByText("Сборка")
    expect(
      build.compareDocumentPosition(review) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    expect(within(rowOf("Сборка")).getByText("Готово")).toBeInTheDocument()

    await userEvent.setup().click(screen.getByText(/Diff summary/))
    const diffPath = screen.getByText("apps/web/src/App.tsx")
    expect(diffPath.closest("details")).not.toBeNull()
    expect(screen.getByText("+12")).toBeInTheDocument()
    expect(screen.getByText("−3")).toBeInTheDocument()
    expect(screen.queryAllByText("diff --git")).toHaveLength(0)
  })

  it("shows the task details, spec and acceptance criteria", async () => {
    await i18n.changeLanguage("ru")
    installApiMock(
      baseRoutes({
        [`GET /api/intents/${intentId}/evidence`]: () => jsonResponse(emptyEvidence),
        [`GET /api/intents/${intentId}/findings`]: () =>
          jsonResponse({ items: [], nextCursor: null }),
      }),
    )
    renderApp(`/intents/${intentId}/tasks/web-ui`)

    expect(
      await screen.findByText("Шаги появятся, когда задача начнётся."),
    ).toBeInTheDocument()
    expect(screen.getByText("Все экраны §10.")).toBeInTheDocument()
    expect(screen.getByText("apps/web/src")).toBeInTheDocument()
    expect(screen.getByText("test-reviewer")).toBeInTheDocument()
    expect(screen.getByText("AC-1")).toBeInTheDocument()
    expect(screen.getByText("Зависимости").nextElementSibling).toHaveTextContent("—")
  })

  it("orders a bugfix task's steps by the workflow", async () => {
    await i18n.changeLanguage("ru")
    const task = {
      id: "bug-1",
      title: "Fix bug",
      spec: "Fix the bug.",
      dependsOn: [],
      paths: ["src"],
      acceptance: ["AC-1"],
      reviewLens: "test-reviewer",
      stack: "typescript",
      workflow: "bugfix",
    }
    const job = (id: string, kind: string, createdAt: string) => ({
      id,
      intentId,
      stageId: null,
      runnerId: "00000000-0000-4000-8000-000000000007",
      runtime: "dsh",
      status: "succeeded",
      payload: { kind, taskId: task.id },
      result: null,
      leaseUntil: null,
      attempt: 1,
      createdAt,
      startedAt: createdAt,
      finishedAt: createdAt,
    })
    installApiMock(
      baseRoutes({
        [`GET /api/intents/${intentId}/plan`]: () => jsonResponse({ tasks: [task] }),
        [`GET /api/intents/${intentId}/evidence`]: () =>
          jsonResponse({
            ...emptyEvidence,
            jobs: [
              job("job-build", "build", "2026-01-01T00:01:00.000Z"),
              job("job-review", "review", "2026-01-01T00:02:00.000Z"),
              job("job-reproduce", "reproduce", "2026-01-01T00:03:00.000Z"),
            ],
          }),
        [`GET /api/intents/${intentId}/findings`]: () =>
          jsonResponse({ items: [], nextCursor: null }),
      }),
    )
    renderApp(`/intents/${intentId}/tasks/bug-1`)

    await screen.findByRole("heading", { name: "Fix bug", level: 1 })
    const titles = Array.from(
      document.querySelectorAll(
        '.p-intent-block[aria-labelledby="intent-task-workflow"] .p-intent-row__title',
      ),
    ).map((title) => title.textContent)
    expect(titles).toEqual(["Воспроизведение", "Сборка", "Ревью"])
  })

  it("shows the research report path and link", async () => {
    await i18n.changeLanguage("ru")
    const reportPath = "docs/research/2026-12-05-web-surfaces.md"
    const reportLink = `https://github.com/acme/repo/blob/main/${reportPath}`
    installApiMock(
      baseRoutes({
        [`GET /api/intents/${intentId}/plan`]: () => jsonResponse(researchTaskPlan),
        [`GET /api/intents/${intentId}/evidence`]: () => jsonResponse(researchTaskEvidence),
        [`GET /api/intents/${intentId}/findings`]: () =>
          jsonResponse({ items: [], nextCursor: null }),
      }),
    )
    renderApp(`/intents/${intentId}/tasks/${researchTaskId}`)

    await screen.findByRole("heading", { name: "Исследовать веб-поверхности", level: 1 })
    expect(screen.getByRole("link", { name: reportPath })).toHaveAttribute(
      "href",
      reportLink,
    )
  })

  it("shows its review findings on the task page", async () => {
    await i18n.changeLanguage("ru")
    const foreignFinding = {
      ...finding,
      id: "00000000-0000-4000-8000-000000000099",
      jobId: "00000000-0000-4000-8000-000000000098",
      requirement: "Чужая находка",
    }
    installApiMock(
      baseRoutes({
        [`GET /api/intents/${intentId}/evidence`]: () => jsonResponse(taskEvidence),
        [`GET /api/intents/${intentId}/findings`]: () =>
          jsonResponse({
            items: [...findingsList.items, foreignFinding],
            nextCursor: null,
          }),
      }),
    )
    renderApp(`/intents/${intentId}/tasks/web-ui`)

    const summary = await screen.findByText("Находки ревью")
    await userEvent.setup().click(summary)
    expect(screen.getByText("Вернуть клавиатурный обработчик")).toBeInTheDocument()
    expect(screen.queryByText("Чужая находка")).toBeNull()
    const disclosure = summary.closest("details")
    if (disclosure === null) throw new Error("findings disclosure is missing")
    expect(disclosure.querySelectorAll("li")).toHaveLength(1)
  })
})
