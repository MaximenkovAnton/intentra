import { QueryClientProvider } from "@tanstack/react-query"
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router"
import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import type { ReactElement } from "react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { i18n } from "../../i18n"
import { installApiMock, jsonResponse } from "../../test/apiMock"
import { decisionEscalation, scopeEscalation } from "../../test/fixtures"
import { createTestQueryClient } from "../../test/render"
import type { Escalation } from "../../api/types"
import { BatchQuestionCard } from "./BatchQuestionCard"

const intentId = "00000000-0000-4000-8000-000000000101"
const answersPath = `/api/intents/${intentId}/answers`

const installAnswers = (): { bodies: unknown[]; mock: ReturnType<typeof installApiMock> } => {
  const bodies: unknown[] = []
  const mock = installApiMock({
    [`POST ${answersPath}`]: async (request: Request) => {
      bodies.push(await request.json())
      return jsonResponse({ batchId: "batch-1", answers: [] })
    },
  })
  return { bodies, mock }
}

const renderCard = async (card: ReactElement, queryClient = createTestQueryClient()) => {
  const rootRoute = createRootRoute({ component: () => <Outlet /> })
  const indexRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/",
    component: () => card,
  })
  const workRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/work",
    component: () => <h1>Work</h1>,
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([indexRoute, workRoute]),
    history: createMemoryHistory({ initialEntries: ["/"] }),
  })
  const view = render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  await screen.findByRole("radiogroup")
  return { ...view, router }
}

describe("BatchQuestionCard", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("ru")
  })

  it("sends the whole batch in one POST and collapses to the summary", async () => {
    const { bodies, mock } = installAnswers()
    const queryClient = createTestQueryClient()
    const invalidate = vi.spyOn(queryClient, "invalidateQueries")
    const user = userEvent.setup()

    await renderCard(
      <BatchQuestionCard
        intentId={intentId}
        questions={[scopeEscalation, decisionEscalation] as unknown as Escalation[]}
        canAnswer
        onAnswered={vi.fn()}
      />,
      queryClient,
    )

    expect(screen.getByText("Отвечено 0 из 2")).toBeInTheDocument()
    for (const radio of screen.getAllByRole("radio")) {
      expect(radio).toHaveAttribute("aria-checked", "false")
    }
    expect(screen.getByRole("button", { name: "alpha · Рекомендация" })).toHaveAttribute(
      "aria-pressed",
      "false",
    )
    expect(screen.getByRole("button", { name: "beta · Рекомендация" })).toHaveAttribute(
      "aria-pressed",
      "false",
    )
    expect(screen.getByRole("button", { name: "Ответить все" })).toBeDisabled()

    await user.click(screen.getByRole("button", { name: "alpha · Рекомендация" }))
    await user.click(screen.getByRole("button", { name: "beta · Рекомендация" }))
    await user.click(screen.getByRole("radio", { name: /Отдельный журнал/ }))

    expect(screen.getByText("Отвечено 2 из 2")).toBeInTheDocument()
    const submit = screen.getByRole("button", { name: "Ответить все" })
    expect(submit).toBeEnabled()
    await user.click(submit)

    await waitFor(() => expect(bodies).toHaveLength(1))
    const posts = mock.mock.calls.filter(([request]) => request.method === "POST")
    expect(posts).toHaveLength(1)
    expect(new URL(posts[0]?.[0].url ?? "", "http://localhost").pathname).toBe(answersPath)
    expect(bodies[0]).toEqual({
      batchId: "batch-1",
      answers: [
        { escalationId: scopeEscalation.id, projectKeys: ["alpha", "beta"] },
        { escalationId: decisionEscalation.id, optionId: "decision-b" },
      ],
    })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["intents"] })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["work"] })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["notifications"] })

    expect(await screen.findByText("Ответы отправлены · этап продолжается")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Ответить все" })).toBeNull()
  })

  it("renders the option chrome in the active language", async () => {
    await i18n.changeLanguage("en")
    await renderCard(
      <BatchQuestionCard
        intentId={intentId}
        questions={[scopeEscalation, decisionEscalation] as unknown as Escalation[]}
        canAnswer
        onAnswered={vi.fn()}
      />,
    )

    expect(screen.getByText("Cost: Вторая база")).toBeInTheDocument()
    expect(screen.getByText("Irreversible")).toBeInTheDocument()
    expect(screen.getByText("Reversible")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "alpha · Recommendation" })).toHaveAttribute(
      "aria-pressed",
      "false",
    )
  })

  it("offers custom, unsure and later on a non-scope question", async () => {
    const { bodies } = installAnswers()
    const user = userEvent.setup()
    await renderCard(
      <BatchQuestionCard
        intentId={intentId}
        questions={[decisionEscalation] as unknown as Escalation[]}
        canAnswer
        onAnswered={vi.fn()}
      />,
    )

    expect(document.querySelector(".p-badge")).toBeNull()
    expect(screen.getByText("Рекомендация")).toBeInTheDocument()
    expect(
      screen.getByText("Почему это рекомендуется: Одна база, простые запросы."),
    ).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Позже" })).toHaveAttribute("href", "/work")

    await user.click(screen.getByRole("button", { name: "Не знаю, решите сами" }))
    expect(
      screen.getByText("Решение примет система по рекомендации или значению по умолчанию."),
    ).toBeInTheDocument()
    expect(screen.getByText("Отвечено 1 из 1")).toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: "Свой вариант" }))
    const field = screen.getByRole("textbox", { name: "Свой вариант" })
    await user.type(field, "Хранить в файле")
    expect(screen.getByText("Отвечено 1 из 1")).toBeInTheDocument()
    await waitFor(() =>
      expect(
        JSON.parse(window.localStorage.getItem(`intent-draft:${intentId}:batch-1`) ?? "{}"),
      ).toMatchObject({ [decisionEscalation.id]: { customAnswer: "Хранить в файле" } }),
    )

    await user.click(screen.getByRole("button", { name: "Ответить все" }))
    await waitFor(() => expect(bodies).toHaveLength(1))
    expect(bodies[0]).toEqual({
      batchId: "batch-1",
      answers: [{ escalationId: decisionEscalation.id, customAnswer: "Хранить в файле" }],
    })
  })

  it("moves through options with arrow keys and selects with Space", async () => {
    installAnswers()
    const user = userEvent.setup()
    await renderCard(
      <BatchQuestionCard
        intentId={intentId}
        questions={[decisionEscalation] as unknown as Escalation[]}
        canAnswer
        onAnswered={vi.fn()}
      />,
    )
    const radios = screen.getAllByRole("radio")
    expect(radios[0]).toHaveAttribute("tabindex", "0")
    expect(radios[1]).toHaveAttribute("tabindex", "-1")

    radios[0]!.focus()
    await user.keyboard("{ArrowDown}")
    expect(radios[1]).toHaveAttribute("aria-checked", "true")
    expect(radios[1]).toHaveFocus()
    expect(radios[0]).toHaveAttribute("tabindex", "-1")
    expect(radios[1]).toHaveAttribute("tabindex", "0")

    radios[0]!.focus()
    await user.keyboard(" ")
    expect(radios[0]).toHaveAttribute("aria-checked", "true")
  })

  it("returns to Work from the later link", async () => {
    installAnswers()
    const user = userEvent.setup()
    const { router } = await renderCard(
      <BatchQuestionCard
        intentId={intentId}
        questions={[decisionEscalation] as unknown as Escalation[]}
        canAnswer
        onAnswered={vi.fn()}
      />,
    )

    await user.click(screen.getByRole("link", { name: "Позже" }))
    await waitFor(() => expect(router.state.location.pathname).toBe("/work"))
    expect(await screen.findByRole("heading", { name: "Work" })).toBeInTheDocument()
  })
})
