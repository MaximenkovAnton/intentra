import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"
import { i18n } from "../i18n"
import type { RouteHandler } from "../test/apiMock"
import { installApiMock, jsonResponse } from "../test/apiMock"
import {
  buildEvidence,
  intentDetail,
  intentId,
  intentMemory,
  intentMessageList,
  intentOverview,
  meContext,
  mixedWorkflowPlan,
  planWithTasks,
  researchTaskEvidence,
  researchTaskPlan,
  user,
  workflowList,
} from "../test/fixtures"
import { renderApp } from "../test/render"

const baseRoutes = (overrides: Record<string, RouteHandler> = {}) => ({
  "GET /api/auth/me": () => jsonResponse(user),
  "GET /api/me/context": () => jsonResponse(meContext),
  [`GET /api/intents/${intentId}`]: () => jsonResponse(intentDetail),
  [`GET /api/intents/${intentId}/overview`]: () => jsonResponse(intentOverview),
  [`GET /api/intents/${intentId}/plan`]: () => jsonResponse(planWithTasks),
  [`GET /api/intents/${intentId}/evidence`]: () => jsonResponse(buildEvidence),
  [`GET /api/intents/${intentId}/findings`]: () => jsonResponse({ items: [], nextCursor: null }),
  [`GET /api/intents/${intentId}/memory`]: () => jsonResponse(intentMemory),
  [`GET /api/intents/${intentId}/messages`]: () => jsonResponse(intentMessageList),
  "GET /api/workflows": () => jsonResponse(workflowList),
  ...overrides,
})

const rowAt = (depth: number): HTMLElement => {
  const row = document.querySelector<HTMLElement>(`.p-intent-row[data-depth="${depth}"]`)
  if (row === null) throw new Error(`row at depth ${depth} is missing`)
  return row
}

const verifyCatalog = {
  items: workflowList.items.map((workflow) =>
    workflow.scope === "task" && workflow.id === "feature-delivery"
      ? {
          ...workflow,
          stages: [...workflow.stages, { id: "verify", kind: "verify", title: "Verify" }],
        }
      : workflow,
  ),
}

const expectThreeRows = async (): Promise<void> => {
  await waitFor(() => {
    expect(document.querySelectorAll(".p-intent-row")).toHaveLength(3)
  })
}

describe("IntentExecutionTab", () => {
  it("renders the plan as one hierarchy with the shared row component", async () => {
    await i18n.changeLanguage("ru")
    installApiMock(baseRoutes())
    renderApp(`/intents/${intentId}/execution`)

    await expectThreeRows()

    expect(rowAt(0)).toHaveAttribute("data-depth", "0")
    expect(rowAt(1)).toHaveAttribute("data-depth", "1")
    expect(rowAt(2)).toHaveAttribute("data-depth", "2")

    expect(within(rowAt(0)).getByText("Хранить интенты")).toBeInTheDocument()
    expect(within(rowAt(1)).getByText("Web UI")).toBeInTheDocument()
    expect(within(rowAt(2)).getByText("Сборка")).toBeInTheDocument()
    expect(within(rowAt(1)).getByText("Пайплайн: Доставка фичи")).toHaveClass("badge")
  })

  it("collapses a task's workflow steps", async () => {
    await i18n.changeLanguage("ru")
    installApiMock(baseRoutes())
    const userEventApi = userEvent.setup()
    renderApp(`/intents/${intentId}/execution`)

    await expectThreeRows()
    expect(screen.getByText("Сборка")).toBeInTheDocument()

    await userEventApi.click(
      within(rowAt(1)).getByRole("button", { name: "Свернуть подзадачи" }),
    )
    expect(
      within(rowAt(1)).getByRole("button", { name: "Развернуть подзадачи" }),
    ).toHaveAttribute("aria-expanded", "false")
    expect(screen.queryByText("Сборка")).toBeNull()

    await userEventApi.click(
      within(rowAt(1)).getByRole("button", { name: "Развернуть подзадачи" }),
    )
    expect(
      within(rowAt(1)).getByRole("button", { name: "Свернуть подзадачи" }),
    ).toHaveAttribute("aria-expanded", "true")
    expect(screen.getByText("Сборка")).toBeInTheDocument()
  })

  it("navigates into a task from its row", async () => {
    await i18n.changeLanguage("ru")
    installApiMock(baseRoutes())
    const userEventApi = userEvent.setup()
    const view = renderApp(`/intents/${intentId}/execution`)

    await expectThreeRows()
    await userEventApi.click(within(rowAt(1)).getByRole("link", { name: "Web UI" }))

    await waitFor(() => {
      expect(view.router.state.location.pathname).toBe(`/intents/${intentId}/tasks/web-ui`)
    })
  })

  it("shows a reworked task as done, not failed", async () => {
    await i18n.changeLanguage("ru")
    const job = buildEvidence.jobs[0]
    if (job === undefined) throw new Error("build evidence fixture is missing its job")
    const jobs = [
      { ...job, id: "job-build-1" },
      {
        ...job,
        id: "job-review-1",
        status: "failed" as const,
        payload: { kind: "review", taskId: "web-ui" },
        result: null,
        createdAt: "2026-01-01T00:02:00.000Z",
        finishedAt: "2026-01-01T00:03:00.000Z",
      },
      {
        ...job,
        id: "job-build-2",
        createdAt: "2026-01-01T00:04:00.000Z",
        finishedAt: "2026-01-01T00:05:00.000Z",
      },
      {
        ...job,
        id: "job-review-2",
        payload: { kind: "review", taskId: "web-ui" },
        result: null,
        createdAt: "2026-01-01T00:05:00.000Z",
        finishedAt: "2026-01-01T00:06:00.000Z",
      },
    ]
    const verdicts = [
      {
        id: "verdict-1",
        jobId: "job-review-1",
        role: "test-reviewer",
        decision: "changes",
        artifactSha256: "a".repeat(64),
        round: 1,
      },
      {
        id: "verdict-2",
        jobId: "job-review-2",
        role: "test-reviewer",
        decision: "approve",
        artifactSha256: "b".repeat(64),
        round: 2,
      },
    ]
    installApiMock(
      baseRoutes({
        [`GET /api/intents/${intentId}/evidence`]: () =>
          jsonResponse({ ...buildEvidence, jobs, verdicts }),
      }),
    )
    renderApp(`/intents/${intentId}/execution`)

    await waitFor(() => {
      expect(document.querySelectorAll(".p-intent-row")).toHaveLength(6)
    })
    const taskRow = rowAt(1)
    expect(within(taskRow).queryByText("Сбой")).toBeNull()
    expect(within(taskRow).getByRole("img", { name: "Прогресс 10 из 10" })).toBeInTheDocument()
  })

  it("shows a build that exhausted its retries as a failed task", async () => {
    await i18n.changeLanguage("ru")
    const job = buildEvidence.jobs[0]
    if (job === undefined) throw new Error("build evidence fixture is missing its job")
    const jobs = [
      {
        ...job,
        id: "job-build-expired",
        status: "expired" as const,
        result: null,
        finishedAt: "2026-01-01T00:02:00.000Z",
      },
    ]
    installApiMock(
      baseRoutes({
        [`GET /api/intents/${intentId}/evidence`]: () =>
          jsonResponse({ ...buildEvidence, jobs }),
      }),
    )
    renderApp(`/intents/${intentId}/execution`)

    await waitFor(() => {
      expect(document.querySelectorAll(".p-intent-row")).toHaveLength(3)
    })
    const taskRow = rowAt(1)
    expect(within(taskRow).getByText("Сбой")).toBeInTheDocument()
    expect(within(taskRow).getByRole("img", { name: "Прогресс 0 из 10" })).toBeInTheDocument()
    expect(within(rowAt(2)).getByText("Истёк")).toBeInTheDocument()
  })

  it("shows a review that ended without a verdict as a failed task", async () => {
    await i18n.changeLanguage("ru")
    const job = buildEvidence.jobs[0]
    if (job === undefined) throw new Error("build evidence fixture is missing its job")
    const jobs = [
      job,
      {
        ...job,
        id: "job-review-expired",
        status: "expired" as const,
        payload: { kind: "review", taskId: "web-ui" },
        result: null,
        createdAt: "2026-01-01T00:03:00.000Z",
        finishedAt: "2026-01-01T00:04:00.000Z",
      },
    ]
    installApiMock(
      baseRoutes({
        [`GET /api/intents/${intentId}/evidence`]: () =>
          jsonResponse({ ...buildEvidence, jobs }),
      }),
    )
    renderApp(`/intents/${intentId}/execution`)

    await waitFor(() => {
      expect(document.querySelectorAll(".p-intent-row")).toHaveLength(4)
    })
    const taskRow = rowAt(1)
    expect(within(taskRow).getByText("Сбой")).toBeInTheDocument()
    expect(within(taskRow).getByRole("img", { name: "Прогресс 5 из 10" })).toBeInTheDocument()
    const reviewRow =
      document.querySelectorAll<HTMLElement>('.p-intent-row[data-depth="2"]')[1]
    if (reviewRow === undefined) throw new Error("review step row is missing")
    expect(within(reviewRow).getByText("Ревью")).toBeInTheDocument()
    expect(within(reviewRow).getByText("Истёк")).toBeInTheDocument()
  })

  it("shows a failed verify with one reason line per problem", async () => {
    await i18n.changeLanguage("ru")
    const job = buildEvidence.jobs[0]
    if (job === undefined) throw new Error("build evidence fixture is missing its job")
    const jobs = [
      job,
      {
        ...job,
        id: "job-verify-failed",
        status: "failed" as const,
        payload: { kind: "verify", taskId: "web-ui" },
        result: {
          report: {
            gates: [{ criterion: "build", status: "fail", durationMs: 5, exitCode: 1 }],
            claims: [{ statement: "AC-7 не закрыт", status: "contradicted" }],
            dodRows: [{ dodRowId: "dod-1", status: "fail" }],
          },
        },
        createdAt: "2026-01-01T00:03:00.000Z",
        startedAt: "2026-01-01T00:03:00.000Z",
        finishedAt: "2026-01-01T00:04:00.000Z",
      },
    ]
    installApiMock(
      baseRoutes({
        [`GET /api/intents/${intentId}/evidence`]: () =>
          jsonResponse({ ...buildEvidence, jobs }),
        "GET /api/workflows": () => jsonResponse(verifyCatalog),
      }),
    )
    renderApp(`/intents/${intentId}/execution`)

    await waitFor(() => {
      expect(document.querySelectorAll(".p-intent-row")).toHaveLength(4)
    })
    expect(within(rowAt(1)).getByText("Сбой")).toBeInTheDocument()
    const reasons = screen.getByRole("list", { name: "Причины сбоя проверки" })
    expect(within(reasons).getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      "Противоречие: AC-7 не закрыт",
      "Строка DoD dod-1 не выполнена",
      "Гейт «build» не пройден",
    ])
    expect(screen.getByText("Проверка")).toBeInTheDocument()
  })

  it("shows a clean verify as done without reasons", async () => {
    await i18n.changeLanguage("ru")
    const job = buildEvidence.jobs[0]
    if (job === undefined) throw new Error("build evidence fixture is missing its job")
    const jobs = [
      job,
      {
        ...job,
        id: "job-verify-clean",
        payload: { kind: "verify", taskId: "web-ui" },
        result: {
          report: {
            gates: [{ criterion: "tests", status: "pass", durationMs: 5, exitCode: 0 }],
            claims: [],
            dodRows: [],
          },
        },
        createdAt: "2026-01-01T00:03:00.000Z",
        startedAt: "2026-01-01T00:03:00.000Z",
        finishedAt: "2026-01-01T00:04:00.000Z",
      },
    ]
    installApiMock(
      baseRoutes({
        [`GET /api/intents/${intentId}/evidence`]: () =>
          jsonResponse({ ...buildEvidence, jobs }),
        "GET /api/workflows": () => jsonResponse(verifyCatalog),
      }),
    )
    renderApp(`/intents/${intentId}/execution`)

    await waitFor(() => {
      expect(document.querySelectorAll(".p-intent-row")).toHaveLength(4)
    })
    const taskRow = rowAt(1)
    expect(within(taskRow).queryByText("Сбой")).toBeNull()
    expect(within(taskRow).getByRole("img", { name: "Прогресс 10 из 10" })).toBeInTheDocument()
    expect(screen.queryByRole("list", { name: "Причины сбоя проверки" })).toBeNull()
    expect(screen.getByText("Проверка")).toBeInTheDocument()
  })

  it("renders no children container for a task without steps or reasons", async () => {
    await i18n.changeLanguage("ru")
    installApiMock(
      baseRoutes({
        [`GET /api/intents/${intentId}/evidence`]: () =>
          jsonResponse({ ...buildEvidence, jobs: [] }),
      }),
    )
    renderApp(`/intents/${intentId}/execution`)

    await waitFor(() => {
      expect(document.querySelectorAll(".p-intent-row")).toHaveLength(2)
    })
    expect(document.querySelectorAll('.p-intent-row__children[data-depth="2"]')).toHaveLength(0)
  })

  it("shows each task's catalog workflow title", async () => {
    await i18n.changeLanguage("ru")
    installApiMock(
      baseRoutes({
        [`GET /api/intents/${intentId}/plan`]: () => jsonResponse(mixedWorkflowPlan),
      }),
    )
    renderApp(`/intents/${intentId}/execution`)

    await waitFor(() => {
      expect(document.querySelectorAll(".p-intent-row")).toHaveLength(5)
    })
    for (const title of [
      "Пайплайн: Исправление ошибки",
      "Пайплайн: Написание тестов",
      "Пайплайн: Исследование",
      "Пайплайн: Документация",
    ]) {
      expect(screen.getByText(title)).toBeInTheDocument()
    }
  })

  it("renders the default and the unknown task workflow as a badge", async () => {
    await i18n.changeLanguage("ru")
    const task = (id: string, title: string, workflow?: string) => ({
      id,
      title,
      spec: "Spec.",
      dependsOn: [],
      paths: ["src"],
      acceptance: ["AC-1"],
      reviewLens: "test-reviewer",
      stack: "typescript",
      ...(workflow === undefined ? {} : { workflow }),
    })
    installApiMock(
      baseRoutes({
        [`GET /api/intents/${intentId}/plan`]: () =>
          jsonResponse({
            tasks: [
              task("no-workflow", "Без пайплайна"),
              task("unknown-workflow", "Чужой пайплайн", "frontend"),
            ],
          }),
      }),
    )
    renderApp(`/intents/${intentId}/execution`)

    expect(await screen.findByText("Без пайплайна")).toBeInTheDocument()
    expect(screen.getByText("Пайплайн: Доставка фичи")).toBeInTheDocument()
    expect(screen.getByText("Пайплайн: frontend")).toBeInTheDocument()
  })

  it("shows a research task as done after its research job", async () => {
    await i18n.changeLanguage("ru")
    installApiMock(
      baseRoutes({
        [`GET /api/intents/${intentId}/plan`]: () => jsonResponse(researchTaskPlan),
        [`GET /api/intents/${intentId}/evidence`]: () => jsonResponse(researchTaskEvidence),
      }),
    )
    renderApp(`/intents/${intentId}/execution`)

    await waitFor(() => {
      expect(document.querySelectorAll(".p-intent-row")).toHaveLength(3)
    })
    const taskRow = rowAt(1)
    expect(within(taskRow).getByRole("img", { name: "Прогресс 10 из 10" })).toBeInTheDocument()
    expect(within(taskRow).queryByText("Сбой")).toBeNull()
  })

  it("shows an honest empty state and no universal stage list", async () => {
    await i18n.changeLanguage("ru")
    installApiMock(
      baseRoutes({
        [`GET /api/intents/${intentId}/plan`]: () => jsonResponse({ tasks: [] }),
      }),
    )
    renderApp(`/intents/${intentId}/execution`)

    const panel = await screen.findByRole("tabpanel")
    expect(await within(panel).findByText("Задачи ещё не появились")).toBeInTheDocument()
    expect(
      within(panel).getByText(
        "Когда Intentra разобьёт намерение на задачи, они появятся здесь единым списком.",
      ),
    ).toBeInTheDocument()
    expect(panel.querySelectorAll(".p-intent-row")).toHaveLength(0)
    for (const stage of ["Спека", "Критик", "План", "Сборка"]) {
      expect(within(panel).queryByText(stage)).toBeNull()
    }
  })
})
