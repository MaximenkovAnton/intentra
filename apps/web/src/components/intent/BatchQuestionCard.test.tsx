import { QueryClientProvider } from "@tanstack/react-query"
import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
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

describe("BatchQuestionCard", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("ru")
  })

  it("sends the whole batch in one POST and collapses to the summary", async () => {
    const { bodies, mock } = installAnswers()
    const queryClient = createTestQueryClient()
    const invalidate = vi.spyOn(queryClient, "invalidateQueries")
    const user = userEvent.setup()

    render(
      <QueryClientProvider client={queryClient}>
        <BatchQuestionCard
          intentId={intentId}
          questions={[scopeEscalation, decisionEscalation] as unknown as Escalation[]}
          canAnswer
          onAnswered={vi.fn()}
        />
      </QueryClientProvider>,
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
    render(
      <QueryClientProvider client={createTestQueryClient()}>
        <BatchQuestionCard
          intentId={intentId}
          questions={[scopeEscalation, decisionEscalation] as unknown as Escalation[]}
          canAnswer
          onAnswered={vi.fn()}
        />
      </QueryClientProvider>,
    )

    expect(screen.getByText("Cost: Вторая база")).toBeInTheDocument()
    expect(screen.getByText("Irreversible")).toBeInTheDocument()
    expect(screen.getByText("Reversible")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "alpha · Recommendation" })).toHaveAttribute(
      "aria-pressed",
      "false",
    )
  })
})
