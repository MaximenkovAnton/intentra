import { QueryClientProvider } from "@tanstack/react-query"
import type { ReplaceRunnerGroupsInput, RunnerGroup, RunnerGroupList } from "@intentra/contracts"
import { render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { beforeEach, describe, expect, it } from "vitest"
import type { RunnerSummary, RunnerSummaryList } from "../../api/types"
import { i18n } from "../../i18n"
import { installApiMock, jsonResponse } from "../../test/apiMock"
import {
  ciAlphaOnlyRunnerId,
  ciBetaRunnerId,
  ciRunnerId,
  runnerSummary,
} from "../../test/fixtures"
import { createTestQueryClient } from "../../test/render"
import { RunnerGroupsBlock } from "./RunnerGroupsBlock"

const intentId = "00000000-0000-4000-8000-000000000101"
const alphaId = "00000000-0000-4000-8000-000000000401"
const betaId = "00000000-0000-4000-8000-000000000402"

const alpha = { id: alphaId, key: "alpha", name: "Alpha" }
const beta = { id: betaId, key: "beta", name: "Beta" }
const projects = [alpha, beta]

const runnerSummaryOf = (id: string, name: string, projectKeys: string[]): RunnerSummary => ({
  ...runnerSummary,
  id,
  name,
  projectKeys,
})

const RUNNERS: RunnerSummaryList = {
  items: [
    runnerSummaryOf(ciRunnerId, "ci-builder", ["alpha"]),
    runnerSummaryOf(ciBetaRunnerId, "ci-beta", ["alpha", "beta"]),
    runnerSummaryOf(ciAlphaOnlyRunnerId, "ci-alpha-only", ["alpha"]),
  ],
  nextCursor: null,
}

const groupOf = (
  overrides: Partial<RunnerGroup> & Pick<RunnerGroup, "id" | "position" | "projects">,
): RunnerGroup => ({
  state: "auto",
  reason: null,
  runner: null,
  eligibleRunnerIds: [ciRunnerId, ciBetaRunnerId],
  ...overrides,
})

const listOf = (...groups: RunnerGroup[]): RunnerGroupList => ({ groups })

const installGroups = (initial: RunnerGroupList) => {
  const putBodies: ReplaceRunnerGroupsInput[] = []
  const mutationPaths: string[] = []
  const mock = installApiMock({
    [`GET /api/intents/${intentId}/runner-groups`]: () => jsonResponse(initial),
    "GET /api/runners": () => jsonResponse(RUNNERS),
    [`PUT /api/intents/${intentId}/runner-groups`]: async (request: Request) => {
      mutationPaths.push(new URL(request.url, "http://localhost").pathname)
      const body = (await request.json()) as ReplaceRunnerGroupsInput
      putBodies.push(body)
      const groups = body.groups.map(
        (group, index): RunnerGroup =>
          groupOf({
            id: group.id ?? `group-${index + 1}`,
            position: index,
            projects: body.groups[index]?.projectIds.map((projectId) =>
              projectId === alphaId ? alpha : beta,
            ) ?? [],
            runner:
              group.runnerId === null
                ? null
                : {
                    id: group.runnerId,
                    name:
                      group.runnerId === ciRunnerId
                        ? "ci-builder"
                        : group.runnerId === ciBetaRunnerId
                          ? "ci-beta"
                          : "ci-alpha-only",
                  },
          }),
      )
      return jsonResponse({ groups })
    },
    [`POST /api/intents/${intentId}/runner-groups/group-2/continue-on-auto`]: (request: Request) => {
      mutationPaths.push(new URL(request.url, "http://localhost").pathname)
      return jsonResponse(initial)
    },
  })
  return { putBodies, mutationPaths, mock }
}

const renderBlock = (canEdit = true) => {
  const user = userEvent.setup()
  const queryClient = createTestQueryClient()
  const view = render(
    <QueryClientProvider client={queryClient}>
      <RunnerGroupsBlock
        intentId={intentId}
        canEdit={canEdit}
        projects={projects}
        title="Группы раннеров"
      />
    </QueryClientProvider>,
  )
  return { ...view, user }
}

const mutationRequests = (mock: ReturnType<typeof installApiMock>): Request[] =>
  mock.mock.calls
    .map(([request]) => request)
    .filter((request) => ["POST", "PUT", "PATCH", "DELETE"].includes(request.method))

describe("RunnerGroupsBlock", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("ru")
  })

  it("splits, pins only an eligible runner and continues on auto", async () => {
    const split = installGroups(listOf(groupOf({ id: "group-1", position: 0, projects })))
    const splitView = renderBlock()
    expect(await screen.findByText("alpha")).toBeInTheDocument()
    expect(screen.getByText("beta")).toBeInTheDocument()
    expect(document.querySelector(".p-intent-group__head .badge")?.textContent).toBe("Авто")

    await splitView.user.click(screen.getByRole("button", { name: "Разделить" }))
    const splitDialog = await screen.findByRole("dialog", { name: "Разделить группу" })
    await splitView.user.click(within(splitDialog).getByRole("checkbox", { name: "beta" }))
    await splitView.user.click(within(splitDialog).getByRole("button", { name: "Разделить" }))
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    await splitView.user.click(screen.getByRole("button", { name: "Сохранить" }))

    await waitFor(() => expect(split.putBodies).toHaveLength(1))
    expect(split.putBodies[0]).toEqual({
      groups: [
        { id: "group-1", runnerId: null, projectIds: [alphaId] },
        { runnerId: null, projectIds: [betaId] },
      ],
    })
    expect(split.mutationPaths).toEqual([`/api/intents/${intentId}/runner-groups`])
    expect(mutationRequests(split.mock)).toHaveLength(1)
    splitView.unmount()

    const pin = installGroups(
      listOf(groupOf({ id: "group-1", position: 0, projects: [alpha] })),
    )
    const pinView = renderBlock()
    expect(await screen.findByText("alpha")).toBeInTheDocument()
    await pinView.user.click(screen.getByRole("button", { name: "Раннер группы Авто" }))
    await waitFor(() => {
      expect(
        screen.getAllByRole("option").map((option) => option.textContent),
      ).toEqual(["Авто", "ci-builder", "ci-beta"])
    })
    expect(screen.queryByRole("option", { name: "ci-alpha-only" })).toBeNull()
    await pinView.user.click(screen.getByRole("option", { name: "ci-builder" }))
    await pinView.user.click(screen.getByRole("button", { name: "Сохранить" }))

    await waitFor(() => expect(pin.putBodies).toHaveLength(1))
    expect(pin.putBodies[0]).toEqual({
      groups: [{ id: "group-1", runnerId: ciRunnerId, projectIds: [alphaId] }],
    })
    expect(pin.mutationPaths).toEqual([`/api/intents/${intentId}/runner-groups`])
    pinView.unmount()

    const waiting = installGroups(
      listOf(
        groupOf({ id: "group-1", position: 0, projects: [alpha] }),
        groupOf({
          id: "group-2",
          position: 1,
          projects: [beta],
          state: "waiting",
          reason: "runner_unbound",
          runner: { id: ciRunnerId, name: "ci-builder" },
        }),
      ),
    )
    const waitingView = renderBlock()
    expect(
      await screen.findByText("Раннер больше не знает проект beta"),
    ).toBeInTheDocument()
    await waitingView.user.click(screen.getByRole("button", { name: "Продолжить на авто" }))

    await waitFor(() => expect(waiting.mutationPaths).toHaveLength(1))
    expect(waiting.mutationPaths[0]).toBe(
      `/api/intents/${intentId}/runner-groups/group-2/continue-on-auto`,
    )
    expect(waiting.putBodies).toHaveLength(0)
    waitingView.unmount()
  })

  it("merges two auto groups in one PUT", async () => {
    const merge = installGroups(
      listOf(
        groupOf({ id: "group-1", position: 0, projects: [alpha] }),
        groupOf({ id: "group-2", position: 1, projects: [beta] }),
      ),
    )
    const view = renderBlock()
    expect(await screen.findByText("alpha")).toBeInTheDocument()

    await view.user.click(screen.getByRole("button", { name: "Объединить" }))
    await view.user.click(screen.getByRole("button", { name: "Сохранить" }))

    await waitFor(() => expect(merge.putBodies).toHaveLength(1))
    expect(merge.putBodies[0]).toEqual({
      groups: [{ id: "group-1", runnerId: null, projectIds: [alphaId, betaId] }],
    })
    expect(merge.mutationPaths).toHaveLength(1)
  })

  it("moves a project into a pinned group and clears the pin it cannot keep", async () => {
    const move = installGroups(
      listOf(
        groupOf({
          id: "group-1",
          position: 0,
          projects: [alpha],
          state: "pinned",
          runner: { id: ciAlphaOnlyRunnerId, name: "ci-alpha-only" },
          eligibleRunnerIds: [ciAlphaOnlyRunnerId],
        }),
        groupOf({ id: "group-2", position: 1, projects: [beta] }),
      ),
    )
    const view = renderBlock()
    expect(await screen.findByText("beta")).toBeInTheDocument()
    const betaRow = screen.getByText("beta").closest("li")
    if (betaRow === null) throw new Error("no project row around beta")

    await view.user.click(within(betaRow).getByRole("button", { name: "Переместить" }))
    await view.user.click(await screen.findByRole("menuitem", { name: "ci-alpha-only" }))
    await view.user.click(screen.getByRole("button", { name: "Сохранить" }))

    await waitFor(() => expect(move.putBodies).toHaveLength(1))
    expect(move.putBodies[0]).toEqual({
      groups: [{ id: "group-1", runnerId: null, projectIds: [alphaId, betaId] }],
    })
    expect(move.mutationPaths).toEqual([`/api/intents/${intentId}/runner-groups`])
  })

  it("keeps a pin the moved project is bound to", async () => {
    const move = installGroups(
      listOf(
        groupOf({
          id: "group-1",
          position: 0,
          projects: [alpha],
          state: "pinned",
          runner: { id: ciBetaRunnerId, name: "ci-beta" },
          eligibleRunnerIds: [ciBetaRunnerId],
        }),
        groupOf({ id: "group-2", position: 1, projects: [beta] }),
      ),
    )
    const view = renderBlock()
    expect(await screen.findByText("beta")).toBeInTheDocument()
    const betaRow = screen.getByText("beta").closest("li")
    if (betaRow === null) throw new Error("no project row around beta")

    await view.user.click(within(betaRow).getByRole("button", { name: "Переместить" }))
    await view.user.click(await screen.findByRole("menuitem", { name: "ci-beta" }))
    await view.user.click(screen.getByRole("button", { name: "Сохранить" }))

    await waitFor(() => expect(move.putBodies).toHaveLength(1))
    expect(move.putBodies[0]).toEqual({
      groups: [{ id: "group-1", runnerId: ciBetaRunnerId, projectIds: [alphaId, betaId] }],
    })
  })

  it("shows the runner groups read-only to a viewer", async () => {
    const viewer = installGroups(
      listOf(
        groupOf({ id: "group-1", position: 0, projects: [alpha] }),
        groupOf({
          id: "group-2",
          position: 1,
          projects: [beta],
          state: "waiting",
          reason: "runner_unbound",
          runner: { id: ciRunnerId, name: "ci-builder" },
        }),
      ),
    )
    renderBlock(false)

    expect(
      await screen.findByText("Вы наблюдатель: можно смотреть, но не менять."),
    ).toBeInTheDocument()
    expect(await screen.findByText("Раннер больше не знает проект beta")).toBeInTheDocument()
    for (const name of ["Сохранить", "Разделить", "Объединить", "Продолжить на авто", "Переместить"]) {
      expect(screen.queryByRole("button", { name }), name).toBeNull()
    }
    expect(screen.queryByRole("button", { name: /Раннер группы/ })).toBeNull()
    expect(mutationRequests(viewer.mock)).toHaveLength(0)
  })
})
