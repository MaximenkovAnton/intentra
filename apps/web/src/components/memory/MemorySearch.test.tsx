import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { MemorySearch } from "./MemorySearch"
import { i18n } from "../../i18n"
import { installApiMock, jsonResponse } from "../../test/apiMock"

const renderSearch = () => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={queryClient}>
      <MemorySearch projectKey="alpha" />
    </QueryClientProvider>,
  )
}

const searchCalls = (fetchMock: ReturnType<typeof installApiMock>): string[] =>
  fetchMock.mock.calls
    .map(([input]) => String(input.url))
    .filter((url) => url.includes("/memory/search"))

describe("MemorySearch", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("ru")
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it("debounces typing and sends the selected kind", async () => {
    vi.useFakeTimers()
    const fetchMock = installApiMock({
      "GET /api/projects/alpha/memory/search": () => jsonResponse({ items: [] }),
    })
    renderSearch()

    const input = screen.getByRole("textbox", { name: "Поиск по памяти" })
    expect(input).toHaveAttribute("data-surface-search")
    fireEvent.change(input, {
      target: { value: "bubblewrap" },
    })
    fireEvent.click(screen.getByRole("button", { name: "Утверждения" }))

    await act(async () => {
      vi.advanceTimersByTime(249)
    })
    expect(searchCalls(fetchMock)).toHaveLength(0)

    await act(async () => {
      vi.advanceTimersByTime(1)
      await Promise.resolve()
    })
    expect(searchCalls(fetchMock)).toHaveLength(1)
    expect(searchCalls(fetchMock)[0]).toContain("q=bubblewrap")
    expect(searchCalls(fetchMock)[0]).toContain("kind=claim")

    fireEvent.change(input, {
      target: { value: "   " },
    })
    await act(async () => {
      vi.advanceTimersByTime(250)
      await Promise.resolve()
    })
    expect(searchCalls(fetchMock)).toHaveLength(1)
  })

  it("searches every project in workspace scope and labels the results", async () => {
    const fetchMock = installApiMock({
      "GET /api/projects/alpha/memory/search": () =>
        jsonResponse({
          items: [
            {
              id: "hit-alpha",
              kind: "claim",
              text: "Alpha hit",
              score: 0.9,
              meta: { status: "fresh", createdAt: "2026-11-26T10:00:00.000Z" },
            },
          ],
        }),
      "GET /api/projects/beta/memory/search": () =>
        jsonResponse({
          items: [
            {
              id: "hit-beta",
              kind: "claim",
              text: "Beta hit",
              score: 0.8,
              meta: { status: "fresh", createdAt: "2026-11-26T10:00:00.000Z" },
            },
          ],
        }),
    })
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={queryClient}>
        <MemorySearch
          projects={[
            { key: "alpha", name: "Alpha" },
            { key: "beta", name: "Beta" },
          ]}
        />
      </QueryClientProvider>,
    )

    fireEvent.change(screen.getByRole("textbox", { name: "Поиск по памяти" }), {
      target: { value: "hit" },
    })
    await waitFor(() => {
      expect(searchCalls(fetchMock)).toHaveLength(2)
    })
    expect(await screen.findByText("Alpha hit")).toBeInTheDocument()
    expect(await screen.findByText("Beta hit")).toBeInTheDocument()
    expect(screen.getByText("Alpha")).toBeInTheDocument()
    expect(screen.getByText("Beta")).toBeInTheDocument()
  })
})
