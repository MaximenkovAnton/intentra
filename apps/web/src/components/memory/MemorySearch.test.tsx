import { act, fireEvent, render, screen } from "@testing-library/react"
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

    fireEvent.change(screen.getByRole("textbox", { name: "Поиск по памяти" }), {
      target: { value: "bubblewrap" },
    })
    fireEvent.click(screen.getByRole("button", { name: /Тип/ }))
    fireEvent.click(screen.getByRole("option", { name: "claim" }))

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

    fireEvent.change(screen.getByRole("textbox", { name: "Поиск по памяти" }), {
      target: { value: "   " },
    })
    await act(async () => {
      vi.advanceTimersByTime(250)
      await Promise.resolve()
    })
    expect(searchCalls(fetchMock)).toHaveLength(1)
  })
})
